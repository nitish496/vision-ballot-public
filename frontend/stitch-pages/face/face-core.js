/**
 * Vision Ballot — face recognition, the real one.
 *
 * Everything here runs in the browser. face-api.js (vendor/face-api.js) and
 * its models (face-models/) do the detection and produce a 128-float
 * "descriptor" per face; only those numbers are ever sent to the server.
 * The photo and the camera frames never leave the device, and the server
 * stores descriptors only. Descriptors are still sensitive biometric data;
 * not storing photos does not make them anonymous or safe to publish.
 *
 * Why this file exists separately from the page code: the earlier camera
 * attempt lived inline in officer-auth.html and swallowed every problem into
 * one console warning, so "the camera doesn't work" was impossible to
 * diagnose. Here every failure has a distinct code and a plain-English
 * message, and the quality rules that decide whether a capture is good
 * enough to trust live in one place used by both enrollment and verification
 * — if the two sides disagreed about what counts as a usable face, matching
 * would quietly get worse.
 *
 * Usage:
 *   await VBFace.loadModels();                  // once per page
 *   const cam = await VBFace.startCamera(videoEl);
 *   const capture = await VBFace.captureFromCamera(videoEl);
 *   // capture.ok -> capture.descriptor (128 floats)
 *   VBFace.stopCamera();
 *   const fromFile = await VBFace.descriptorFromFile(file);   // enrollment
 */
(function (global) {
  "use strict";

  // ---- Tunables ---------------------------------------------------------
  // A face smaller than this in the frame carries too little detail for a
  // reliable descriptor. Expressed as a fraction of the shorter side of the
  // frame so it holds at any resolution. This is the single biggest cause of
  // "it enrolled fine but never matches later": a reference computed from a
  // tiny, distant face.
  var MIN_FACE_RATIO = 0.18;
  // face-api's detector score for the chosen face. Below this it's probably
  // not a face, or is too blurred/occluded to describe well.
  var MIN_DETECTION_SCORE = 0.5;
  // A live capture samples several frames and keeps the best-scoring one.
  // One frame can easily catch a blink or motion blur; a handful costs a
  // few hundred milliseconds and removes most of that luck.
  var CAPTURE_FRAMES = 5;
  var CAPTURE_FRAME_GAP_MS = 120;
  // Hard ceiling on one capture attempt. Without it, the failure path costs
  // frames x detection time — on a slow laptop that measured ~8 seconds of
  // silence before "no face was found", which at a polling booth reads as a
  // frozen terminal. The happy path already exits early on a confident frame;
  // this bounds the unhappy one so the operator always gets an answer fast.
  var CAPTURE_BUDGET_MS = 3500;
  // Stop sampling as soon as a frame is this clear. Measured against a real,
  // well-lit camera feed, a good frame scores around 0.83 — an earlier 0.90
  // bar was never reached in practice, so every capture ran the full frame
  // budget and took seconds longer than it needed to. Frames between
  // MIN_DETECTION_SCORE and this still get sampled to the end, and the best
  // one wins.
  var EARLY_EXIT_SCORE = 0.8;
  // The detector rescales whatever it is given to DETECTOR_INPUT_SIZE, so
  // handing it a full 1080p frame buys no accuracy and costs real time in
  // drawImage + tensor conversion. Capping the long side keeps HD webcams as
  // quick as VGA ones.
  var MAX_CAPTURE_LONG_SIDE = 640;
  // TinyFaceDetector's input size. 416 is the library default and a good
  // accuracy/speed balance on laptop webcams; pinned explicitly so behaviour
  // doesn't shift with a library upgrade.
  var DETECTOR_INPUT_SIZE = 416;
  var MODEL_URL = "face-models";
  var CAMERA_READY_TIMEOUT_MS = 10000;

  // ---- Failure codes ----------------------------------------------------
  // Every function below returns { ok: false, code, message } rather than
  // throwing, so a caller can react to the specific problem (and so a page
  // never dies with an unhandled rejection because a user tilted their head).
  var ERR = {
    LIB_MISSING: "LIB_MISSING",
    MODELS_FAILED: "MODELS_FAILED",
    INSECURE_CONTEXT: "INSECURE_CONTEXT",
    NO_CAMERA_API: "NO_CAMERA_API",
    PERMISSION_DENIED: "PERMISSION_DENIED",
    NO_CAMERA_FOUND: "NO_CAMERA_FOUND",
    CAMERA_BUSY: "CAMERA_BUSY",
    CAMERA_TIMEOUT: "CAMERA_TIMEOUT",
    CAMERA_ERROR: "CAMERA_ERROR",
    NOT_STARTED: "NOT_STARTED",
    NO_FACE: "NO_FACE",
    MULTIPLE_FACES: "MULTIPLE_FACES",
    FACE_TOO_SMALL: "FACE_TOO_SMALL",
    LOW_CONFIDENCE: "LOW_CONFIDENCE",
    BAD_IMAGE: "BAD_IMAGE",
  };

  var modelsLoaded = false;
  var modelsLoading = null;
  var activeStream = null;

  function fail(code, message, extra) {
    var out = { ok: false, code: code, message: message };
    if (extra) {
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
    }
    return out;
  }

  function haveLib() {
    return typeof global.faceapi !== "undefined";
  }

  function detectorOptions() {
    return new global.faceapi.TinyFaceDetectorOptions({
      inputSize: DETECTOR_INPUT_SIZE,
      scoreThreshold: 0.3, // permissive at detect time; MIN_DETECTION_SCORE judges the result
    });
  }

  // ---- Models -----------------------------------------------------------
  // Concurrent callers share one load (the models are ~7MB; loading them
  // twice on one page would be a visible stall for no reason).
  function loadModels(modelUrl) {
    if (modelsLoaded) return Promise.resolve({ ok: true, alreadyLoaded: true });
    if (modelsLoading) return modelsLoading;

    if (!haveLib()) {
      return Promise.resolve(
        fail(
          ERR.LIB_MISSING,
          "The face recognition library didn't load. Check that vendor/face-api.js is present and loaded before this script."
        )
      );
    }

    var url = modelUrl || MODEL_URL;
    modelsLoading = Promise.all([
      global.faceapi.nets.tinyFaceDetector.loadFromUri(url),
      global.faceapi.nets.faceLandmark68Net.loadFromUri(url),
      global.faceapi.nets.faceRecognitionNet.loadFromUri(url),
    ])
      .then(function () {
        modelsLoaded = true;
        modelsLoading = null;
        // One throwaway detection on a blank canvas. The first ever call pays
        // for WebGL shader compilation and JIT warmup — several hundred ms to
        // a second or more — and paying it here, while a progress message is
        // already on screen, keeps it out of the user's first real capture.
        return warmUp().then(function () {
          return { ok: true };
        });
      })
      .catch(function (err) {
        modelsLoading = null;
        return fail(
          ERR.MODELS_FAILED,
          "The face recognition models couldn't be downloaded. Check that the face-models folder was deployed alongside this page.",
          { detail: String(err && err.message ? err.message : err) }
        );
      });
    return modelsLoading;
  }

  function warmUp() {
    try {
      var c = document.createElement("canvas");
      c.width = 160;
      c.height = 120;
      var cx = c.getContext("2d");
      cx.fillStyle = "#808080";
      cx.fillRect(0, 0, c.width, c.height);
      return detectAll(c).then(
        function () {},
        function () {}
      );
    } catch (e) {
      return Promise.resolve();
    }
  }

  // ---- Camera -----------------------------------------------------------
  function classifyCameraError(err) {
    var name = (err && err.name) || "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      return fail(
        ERR.PERMISSION_DENIED,
        "Camera access was blocked. Allow camera access for this site in your browser, then try again."
      );
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return fail(
        ERR.NO_CAMERA_FOUND,
        "No camera was found on this device. Connect a camera and try again."
      );
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return fail(
        ERR.CAMERA_BUSY,
        "The camera is in use by another application. Close anything else using it and try again."
      );
    }
    if (name === "OverconstrainedError") {
      return fail(
        ERR.CAMERA_ERROR,
        "This camera doesn't support the requested video settings."
      );
    }
    return fail(ERR.CAMERA_ERROR, "The camera couldn't be started.", {
      detail: String((err && err.message) || err || ""),
    });
  }

  // Waits for the video element to actually have pixels. Without this, the
  // first capture can read a 0x0 or all-black frame — the camera light is on
  // but the first frames haven't arrived yet, which looks exactly like "no
  // face detected" and is impossible to explain to a user.
  function waitForVideoReady(video) {
    return new Promise(function (resolve) {
      if (video.readyState >= 2 && video.videoWidth > 0) return resolve(true);
      var done = false;
      var timer = setTimeout(function () {
        if (!done) {
          done = true;
          cleanup();
          resolve(false);
        }
      }, CAMERA_READY_TIMEOUT_MS);
      function onReady() {
        if (done) return;
        if (video.videoWidth > 0) {
          done = true;
          clearTimeout(timer);
          cleanup();
          resolve(true);
        }
      }
      function cleanup() {
        video.removeEventListener("loadeddata", onReady);
        video.removeEventListener("playing", onReady);
        video.removeEventListener("canplay", onReady);
      }
      video.addEventListener("loadeddata", onReady);
      video.addEventListener("playing", onReady);
      video.addEventListener("canplay", onReady);
    });
  }

  function startCamera(video, opts) {
    opts = opts || {};
    // getUserMedia is only available in a secure context. Served over plain
    // http:// (other than localhost) the API is simply absent, which would
    // otherwise surface as the unhelpful "no camera API" case.
    if (!global.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      return Promise.resolve(
        fail(
          ERR.INSECURE_CONTEXT,
          "Cameras only work on a secure (https://) page. Open this page over https and try again."
        )
      );
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.resolve(
        fail(ERR.NO_CAMERA_API, "This browser doesn't support camera access.")
      );
    }

    return navigator.mediaDevices
      .getUserMedia({
        video: {
          width: { ideal: opts.width || 640 },
          height: { ideal: opts.height || 480 },
          facingMode: opts.facingMode || "user",
        },
        audio: false,
      })
      .then(function (stream) {
        stopCamera(); // never leave a previous stream running
        activeStream = stream;
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        var playPromise = video.play();
        return (playPromise && playPromise.catch ? playPromise.catch(function () {}) : Promise.resolve())
          .then(function () {
            return waitForVideoReady(video);
          })
          .then(function (ready) {
            if (!ready) {
              stopCamera();
              return fail(
                ERR.CAMERA_TIMEOUT,
                "The camera turned on but sent no picture. Try unplugging and reconnecting it, or pick a different camera."
              );
            }
            return {
              ok: true,
              width: video.videoWidth,
              height: video.videoHeight,
              label: (stream.getVideoTracks()[0] || {}).label || "",
            };
          });
      })
      .catch(classifyCameraError);
  }

  // Releases the camera. Worth being strict about: a stream left running
  // keeps the camera light on after sign-in, which users reasonably read as
  // the site still watching them.
  function stopCamera(video) {
    if (activeStream) {
      activeStream.getTracks().forEach(function (t) {
        try {
          t.stop();
        } catch (e) {
          /* already stopped */
        }
      });
      activeStream = null;
    }
    if (video) {
      try {
        video.srcObject = null;
      } catch (e) {
        /* ignore */
      }
    }
  }

  function cameraRunning() {
    return Boolean(activeStream && activeStream.getVideoTracks().some(function (t) {
      return t.readyState === "live";
    }));
  }

  // ---- Quality rules ----------------------------------------------------
  // Shared by enrollment and verification on purpose: a reference photo and
  // a live capture have to be judged by the same standard, or the two sides
  // drift apart and matching degrades in ways that are very hard to debug.
  function judgeDetections(detections, frameWidth, frameHeight) {
    if (!detections || detections.length === 0) {
      return fail(
        ERR.NO_FACE,
        "No face was found. Look straight at the camera, with your face well lit and filling a good part of the frame."
      );
    }
    if (detections.length > 1) {
      // Picking "the biggest face" here would mean that in a queue at a
      // polling booth, the wrong person could be enrolled or verified.
      return fail(
        ERR.MULTIPLE_FACES,
        detections.length +
          " faces are in view. Only one person may be in frame — ask anyone else to step out of the camera's view."
      );
    }

    var det = detections[0];
    var box = det.detection.box;
    var score = det.detection.score;
    var shorterSide = Math.min(frameWidth, frameHeight);
    var faceRatio = Math.min(box.width, box.height) / shorterSide;

    if (faceRatio < MIN_FACE_RATIO) {
      return fail(
        ERR.FACE_TOO_SMALL,
        "Your face is too small in the frame to check reliably. Move closer to the camera.",
        { faceRatio: Number(faceRatio.toFixed(3)), required: MIN_FACE_RATIO }
      );
    }
    if (score < MIN_DETECTION_SCORE) {
      return fail(
        ERR.LOW_CONFIDENCE,
        "The camera couldn't get a clear enough view of the face. Improve the lighting, hold still, and try again.",
        { score: Number(score.toFixed(3)), required: MIN_DETECTION_SCORE }
      );
    }

    return {
      ok: true,
      descriptor: Array.from(det.descriptor),
      quality: {
        score: Number(score.toFixed(3)),
        faceRatio: Number(faceRatio.toFixed(3)),
        box: { width: Math.round(box.width), height: Math.round(box.height) },
      },
    };
  }

  function detectAll(input) {
    return global.faceapi
      .detectAllFaces(input, detectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptors();
  }

  // ---- Capture from the live camera -------------------------------------
  function captureFromCamera(video, opts) {
    opts = opts || {};
    if (!modelsLoaded) {
      return Promise.resolve(
        fail(ERR.MODELS_FAILED, "Face recognition isn't ready yet. Wait for it to finish loading and try again.")
      );
    }
    if (!cameraRunning()) {
      return Promise.resolve(fail(ERR.NOT_STARTED, "The camera isn't running."));
    }
    if (!video.videoWidth) {
      return Promise.resolve(
        fail(ERR.CAMERA_TIMEOUT, "The camera isn't sending a picture yet. Give it a moment and try again.")
      );
    }

    var frames = opts.frames || CAPTURE_FRAMES;
    var budgetMs = opts.budgetMs || CAPTURE_BUDGET_MS;
    var deadline = Date.now() + budgetMs;

    // Keep the camera's real aspect ratio — a fixed-size canvas squashes a
    // 16:9 feed into 4:3, distorting the face and producing a descriptor that
    // matches the same person's undistorted photo less well — but cap the
    // resolution, since the detector downscales to DETECTOR_INPUT_SIZE anyway.
    var scale = Math.min(1, MAX_CAPTURE_LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
    var canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    var ctx = canvas.getContext("2d");

    var best = null;
    var lastFailure = null;

    // How long the previous detection took, so the budget can be honoured
    // rather than overshot. Checking the clock only *between* frames isn't
    // enough: one detection can cost over a second on a machine without
    // hardware acceleration, so a frame started just inside the deadline
    // blows straight through it. The check below refuses to start a frame it
    // doesn't have time to finish.
    var lastCostMs = 0;

    function attempt(n) {
      // Out of frames, or not enough time left for another detection — return
      // the best we have, or the most informative failure, rather than making
      // the user wait any longer.
      if (n >= frames || (n > 0 && Date.now() + lastCostMs > deadline)) {
        if (best) return Promise.resolve(best);
        return Promise.resolve(
          lastFailure ||
            fail(ERR.NO_FACE, "No face was found. Look straight at the camera and try again.")
        );
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      var startedAt = Date.now();
      return detectAll(canvas)
        .then(function (detections) {
          lastCostMs = Date.now() - startedAt;
          var judged = judgeDetections(detections, canvas.width, canvas.height);
          if (judged.ok) {
            // Keep the sharpest frame of the run rather than the first
            // acceptable one.
            if (!best || judged.quality.score > best.quality.score) best = judged;
            // A confident frame is good enough to stop early — no reason to
            // keep the user waiting once we clearly have them.
            if (judged.quality.score >= EARLY_EXIT_SCORE) return best;
          } else {
            // MULTIPLE_FACES is a standing condition, not bad luck on one
            // frame — retrying just delays a message the operator needs now.
            if (judged.code === ERR.MULTIPLE_FACES) return judged;
            lastFailure = judged;
          }
          return new Promise(function (resolve) {
            setTimeout(resolve, opts.frameGapMs || CAPTURE_FRAME_GAP_MS);
          }).then(function () {
            return attempt(n + 1);
          });
        })
        .catch(function (err) {
          return fail(ERR.BAD_IMAGE, "Something went wrong while reading the camera frame.", {
            detail: String((err && err.message) || err),
          });
        });
    }

    return attempt(0);
  }

  // ---- Descriptor from a still photo (enrollment) ------------------------
  function descriptorFromImageElement(img) {
    if (!modelsLoaded) {
      return Promise.resolve(fail(ERR.MODELS_FAILED, "Face recognition isn't ready yet."));
    }
    if (!img.naturalWidth) {
      return Promise.resolve(fail(ERR.BAD_IMAGE, "That image couldn't be read."));
    }
    return detectAll(img)
      .then(function (detections) {
        return judgeDetections(detections, img.naturalWidth, img.naturalHeight);
      })
      .catch(function (err) {
        return fail(ERR.BAD_IMAGE, "That image couldn't be processed.", {
          detail: String((err && err.message) || err),
        });
      });
  }

  function descriptorFromFile(file) {
    if (!file || !/^image\//.test(file.type || "")) {
      return Promise.resolve(fail(ERR.BAD_IMAGE, "Only image files can be used as reference photos."));
    }
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        descriptorFromImageElement(img).then(function (result) {
          URL.revokeObjectURL(url);
          resolve(result);
        });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        resolve(fail(ERR.BAD_IMAGE, "That file isn't an image this browser can open."));
      };
      img.src = url;
    });
  }

  // ---- Local distance helper --------------------------------------------
  // The server is the authority on whether two faces match; this is only for
  // showing an admin how close two captures are while they set enrollment up.
  function distance(a, b) {
    if (!a || !b || a.length !== b.length) return Infinity;
    var sum = 0;
    for (var i = 0; i < a.length; i++) {
      var d = a[i] - b[i];
      sum += d * d;
    }
    return Math.sqrt(sum);
  }

  global.VBFace = {
    ERR: ERR,
    loadModels: loadModels,
    modelsReady: function () {
      return modelsLoaded;
    },
    startCamera: startCamera,
    stopCamera: stopCamera,
    cameraRunning: cameraRunning,
    captureFromCamera: captureFromCamera,
    descriptorFromFile: descriptorFromFile,
    // Exposed so a page that runs its own detection (a booth terminal
    // drawing a live overlay, say) judges a face by exactly the same rules
    // enrollment does, instead of inventing a second, looser standard.
    assessDetections: judgeDetections,
    descriptorFromImageElement: descriptorFromImageElement,
    distance: distance,
    settings: {
      MIN_FACE_RATIO: MIN_FACE_RATIO,
      MIN_DETECTION_SCORE: MIN_DETECTION_SCORE,
      CAPTURE_FRAMES: CAPTURE_FRAMES,
      CAPTURE_BUDGET_MS: CAPTURE_BUDGET_MS,
      EARLY_EXIT_SCORE: EARLY_EXIT_SCORE,
      DETECTOR_INPUT_SIZE: DETECTOR_INPUT_SIZE,
    },
  };
})(window);
