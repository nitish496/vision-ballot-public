# Face recognition — how the real feature works

There are two modes. The demo build runs the first one; the real feature is
the second.

| | `FACE_MODE=simulated` (default) | `FACE_MODE=strict` |
|---|---|---|
| Officer sign-in | passes on a demo flag; a first camera capture self-enrolls | must match a face an admin enrolled beforehand |
| Voter at the booth | voter ID only | voter ID **and** a live face match |
| Nobody enrolled | everything still works | the person is refused, with a reason |

`simulated` is a prototype convenience and is **not** identity verification —
it must never be described to anyone as if it were. `strict` is the real thing.

## Why enrollment exists

Verification compares a live camera capture against a stored reference. With
no reference there is nothing to compare, so the old prototype let the first
capture *become* the reference. That trusts whoever sits down first, which is
the exact hole this feature is supposed to close. In `strict` mode nothing
self-enrolls.

## Giving it the photos

Open **`face-enrollment.html`** and sign in as an admin. For each person:

1. Press **Load models** (about 7 MB, once per visit).
2. Choose *Voter* or *Officer* and pick the person from the list.
3. Drop in **1–5 photos** of that person — or press **Take a shot** to use the
   camera instead.
4. Each photo is judged on the spot. A photo that is rejected says why
   (no face found, more than one face, face too small, too blurry). Only
   accepted photos are used.
5. Press **Save enrollment**.

What makes a good reference photo: one person only, looking at the camera,
face filling a decent part of the frame, evenly lit. Two or three photos in
different lighting beat one perfect photo. Phone selfies are fine.

If you accidentally pick photos of two different people, the save is refused
rather than averaged into a face that belongs to nobody.

## Proving it works before you rely on it

Step 5 on the enrollment page, **Prove it works**, takes a live camera capture
and reports the distance to what is on file, plus whether that counts as a
match. Do this for every person after enrolling them. Finding out at the booth
is too late.

## Booth check-in

**`face-checkin.html`** is the booth-officer terminal: start the camera, type
the voter ID, press check. Each outcome (match, wrong person, no photo on
record, already voted, wrong booth) gets its own plain-English line, because
the officer's next action differs in each case.

## Privacy

Photos and camera frames never leave the device. The browser turns each face
into 128 numbers (a "descriptor") and only those are sent. The database stores
descriptors only — never an image — so a leak or an export of the tables does
not leak anyone's photograph. A descriptor can be compared against another
descriptor; it cannot be turned back into a face.

## Turning the real mode on

Set on the backend (Render → Environment):

```
FACE_MODE=strict
FACE_MATCH_THRESHOLD=0.6     # optional; lower is stricter
```

Enroll everyone **first**, then switch, or nobody will be able to sign in.

`FACE_MATCH_THRESHOLD` is the euclidean-distance ceiling for "same person".
0.6 is what face-api.js recommends for its bundled recognition model. Lower it
(0.5) to make impersonation harder at the cost of more false rejections; raise
it only if real people are being turned away.

Front-end wiring still to do when you switch over: point
`officer-auth.html`'s sign-in step and the booth dashboard's voter check at
`face/face-core.js` (they currently use the older inline camera code and the
ID-only check). `face-enrollment.html` and `face-checkin.html` already use it
and are the reference for how.

## Requirements

- **https** — browsers only allow camera access on a secure page
  (`localhost` is exempt for local testing). Netlify is https already.
- The `face-models/` folder and `vendor/face-api.js` must be deployed
  alongside the pages.
- Roughly 7 MB of model files download on first use, then cache.

## Where the code is

| What | Where |
|---|---|
| Camera + detection + quality rules | `frontend/stitch-pages/face/face-core.js` |
| Enrollment page (admin) | `frontend/stitch-pages/face-enrollment.html` |
| Booth check-in page (officer) | `frontend/stitch-pages/face-checkin.html` |
| Enrollment API | `backend/src/services/faceEnrollment.service.ts` |
| Officer verification | `backend/src/services/faceVerification.service.ts` |
| Voter verification | `backend/src/services/voter.service.ts` |
| Descriptor maths | `backend/src/utils/faceMatch.ts` |
| Tests | `backend/tests/faceEnrollment.test.ts`, `faceStrictMode.test.ts`, `faceRecognition.test.ts` |

## Quality rules a capture must pass

Enrollment and verification use the same rules, deliberately — if the two
sides judged faces differently, matching would quietly get worse.

- exactly one face in frame (a queue behind the voter must not be enrolled)
- face at least 18% of the frame's shorter side
- detector confidence at least 0.5
- a live capture samples up to 5 frames, keeps the clearest, stops early once
  a frame is clearly good, and gives up after 3.5 seconds so a failure is
  reported quickly instead of looking like a frozen terminal
