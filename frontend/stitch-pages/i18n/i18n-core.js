// Vision Ballot language toggle — English <-> Hindi.
//
// How it works: instead of hand-tagging every element with a translation
// key (easy to miss elements, and breaks the moment new markup is added —
// this is what went wrong in earlier attempts), this walks the live DOM and
// matches each text node's trimmed content against window.VG_DICT (see
// dictionary.js). A MutationObserver re-runs that match on anything a
// page's own script inserts later (dashboard rows, banners, the officer
// name in "Quick verification", etc.), so dynamic content is translated
// automatically with zero changes needed in each page's own code.
//
// The original English is cached per text node the first time we see it,
// so switching back to English is an exact restore, not a second lookup.
(function () {
  "use strict";

  var STORAGE_KEY = "voteguard_lang";
  var TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"];
  var originalText = new WeakMap(); // Text node -> {source, rendered}
  var originalAttrs = new WeakMap(); // Element -> { attrName: {source, rendered} }
  var observer = null;
  var originalTitle = null;
  var titleSource = null;
  var dialogRestore = null;
  var templateBindings = new Set();
  var changeListeners = [];
  var listeners = [];
  var selectedLang = "en";
  var observerOptions = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TRANSLATABLE_ATTRS };
  var languages = { en: "English", hi: "हिन्दी", te: "తెలుగు", ta: "தமிழ்", kn: "ಕನ್ನಡ", ml: "മലയാളം" };
  // Core labels for additional languages; untranslated text remains English.
  var extra = {
    "Home": ["ముఖ్య పేజీ", "முகப்பு", "ಮುಖಪುಟ", "മുഖപ്പ്"],
    "Public Portal": ["ప్రజా పోర్టల్", "பொது தளம்", "ಸಾರ್ವಜನಿಕ ಪೋರ್ಟಲ್", "പൊതു പോർട്ടൽ"],
    "Officer Booth": ["అధికారి బూత్", "அலுவலர் சாவடி", "ಅಧಿಕಾರಿ ಬೂತ್", "ഉദ്യോഗസ്ഥ ബൂത്ത്"],
    "Admin Control Center": ["నిర్వాహక నియంత్రణ కేంద్రం", "நிர்வாக கட்டுப்பாட்டு மையம்", "ನಿರ್ವಾಹಕ ನಿಯಂತ್ರಣ ಕೇಂದ್ರ", "അഡ്മിൻ നിയന്ത്രണ കേന്ദ്രം"],
    "Query Console": ["ఫిర్యాదుల విభాగం", "கேள்விகள் பிரிவு", "ಪ್ರಶ್ನೆಗಳ ವಿಭಾಗ", "പരാതി വിഭാഗം"],
    "Live Results": ["ప్రత్యక్ష ఫలితాలు", "நேரடி முடிவுகள்", "ನೇರ ಫಲಿತಾಂಶಗಳು", "തത്സമയ ഫലങ്ങൾ"],
    "About & Hardware": ["గురించి & హార్డ్‌వేర్", "விவரம் & வன்பொருள்", "ಮಾಹಿತಿ ಮತ್ತು ಯಂತ್ರಾಂಶ", "വിവരവും ഹാർഡ്‌വെയറും"],
    "Sign In": ["సైన్ ఇన్", "உள்நுழை", "ಸೈನ್ ಇನ್", "സൈൻ ഇൻ"],
    "Username": ["వినియోగదారు పేరు", "பயனர்பெயர்", "ಬಳಕೆದಾರ ಹೆಸರು", "ഉപയോക്തൃനാമം"],
    "Password": ["పాస్‌వర్డ్", "கடவுச்சொல்", "ಪಾಸ್‌ವರ್ಡ್", "പാസ്‌വേഡ്"],
    "Delete": ["తొలగించు", "நீக்கு", "ಅಳಿಸಿ", "ഇല്ലാതാക്കുക"],
    "Cancel": ["రద్దు", "ரத்து", "ರದ್ದು", "റദ്ദാക്കുക"],
    "Submit": ["సమర్పించు", "சமர்ப்பி", "ಸಲ್ಲಿಸು", "സമർപ്പിക്കുക"],
    "Search": ["వెతుకు", "தேடு", "ಹುಡುಕಿ", "തിരയുക"],
    "Loading...": ["లోడ్ అవుతోంది...", "ஏற்றுகிறது...", "ಲೋಡ್ ಆಗುತ್ತಿದೆ...", "ലോഡ് ചെയ്യുന്നു..."],
    "Vote": ["ఓటు", "வாக்கு", "ಮತ", "വോട്ട്"],
    "Election": ["ఎన్నిక", "தேர்தல்", "ಚುನಾವಣೆ", "തിരഞ്ഞെടുപ്പ്"],
    "Results": ["ఫలితాలు", "முடிவுகள்", "ಫಲಿತಾಂಶಗಳು", "ഫലങ്ങൾ"]
    ,"Dashboard": ["డాష్‌బోర్డ్", "முகப்பு பலகம்", "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್", "ഡാഷ്ബോർഡ്"]
    ,"Voter ID": ["ఓటరు గుర్తింపు సంఖ్య", "வாக்காளர் அடையாள எண்", "ಮತದಾರರ ಗುರುತಿನ ಸಂಖ್ಯೆ", "വോട്ടർ തിരിച്ചറിയൽ നമ്പർ"]
    ,"Name": ["పేరు", "பெயர்", "ಹೆಸರು", "പേര്"]
    ,"Status": ["స్థితి", "நிலை", "ಸ್ಥಿತಿ", "നില"]
    ,"Open": ["తెరిచి ఉంది", "திறந்துள்ளது", "ತೆರೆದಿದೆ", "തുറന്നിരിക്കുന്നു"]
    ,"Resolved": ["పరిష్కరించబడింది", "தீர்க்கப்பட்டது", "ಪರಿಹರಿಸಲಾಗಿದೆ", "പരിഹരിച്ചു"]
    ,"Resolve": ["పరిష్కరించు", "தீர்க்கவும்", "ಪರಿಹರಿಸಿ", "പരിഹരിക്കുക"]
    ,"View Timeline": ["కాలక్రమాన్ని చూడండి", "நிகழ்வு வரிசையைக் காண்க", "ಘಟನೆಗಳ ಕ್ರಮ ನೋಡಿ", "സംഭവക്രമം കാണുക"]
    ,"No queries yet.": ["ఇంకా ఫిర్యాదులు లేవు.", "இதுவரை கேள்விகள் இல்லை.", "ಇನ್ನೂ ಯಾವುದೇ ಪ್ರಶ್ನೆಗಳಿಲ್ಲ.", "ഇതുവരെ പരാതികളില്ല."]
    ,"Election Status": ["ఎన్నిక స్థితి", "தேர்தல் நிலை", "ಚುನಾವಣೆ ಸ್ಥಿತಿ", "തിരഞ്ഞെടുപ്പ് നില"]
    ,"Start Election": ["ఎన్నిక ప్రారంభించు", "தேர்தலைத் தொடங்கு", "ಚುನಾವಣೆ ಪ್ರಾರಂಭಿಸಿ", "തിരഞ്ഞെടുപ്പ് ആരംഭിക്കുക"]
    ,"Close Election": ["ఎన్నిక ముగించు", "தேர்தலை முடி", "ಚುನಾವಣೆ ಮುಚ್ಚಿ", "തിരഞ്ഞെടുപ്പ് അവസാനിപ്പിക്കുക"]
    ,"Enable Vote": ["ఓటును ప్రారంభించు", "வாக்குப்பதிவை இயக்கு", "ಮತದಾನ ಸಕ್ರಿಯಗೊಳಿಸಿ", "വോട്ടെടുപ്പ് സജീവമാക്കുക"]
    ,"Vote Recorded": ["ఓటు నమోదైంది", "வாக்கு பதிவு செய்யப்பட்டது", "ಮತ ದಾಖಲಾಗಿದೆ", "വോട്ട് രേഖപ്പെടുത്തി"]
    ,"Verify": ["ధృవీకరించు", "சரிபார்", "ಪರಿಶೀಲಿಸಿ", "പരിശോധിക്കുക"]
    ,"Logout": ["లాగ్ అవుట్", "வெளியேறு", "ಲಾಗ್ ಔಟ್", "ലോഗ് ഔട്ട്"]
    ,"Language": ["భాష", "மொழி", "ಭಾಷೆ", "ഭാഷ"]
    ,"Officer / Admin Sign-In": ["అధికారి / నిర్వాహక ప్రవేశం", "அலுவலர் / நிர்வாகி உள்நுழைவு", "ಅಧಿಕಾರಿ / ನಿರ್ವಾಹಕ ಪ್ರವೇಶ", "ഉദ്യോഗസ്ഥ / അഡ്മിൻ പ്രവേശനം"]
    ,"Age": ["వయస్సు", "வயது", "ವಯಸ್ಸು", "പ്രായം"]
    ,"Close": ["మూసివేయి", "மூடு", "ಮುಚ್ಚಿ", "അടയ്ക്കുക"]
  };
  try { var savedLang = localStorage.getItem(STORAGE_KEY); if (languages[savedLang]) selectedLang = savedLang; } catch (e) {}

  function lookup(text, lang) {
    var table = (window.VG_I18N_TEMPLATES && window.VG_I18N_TEMPLATES[lang]) || (lang === "hi" ? dict() : (window.VG_SOUTH_DICT && window.VG_SOUTH_DICT[lang])) || {};
    return table[text] || null;
  }
  function translateString(text, lang) {
    var value = lookup(text, lang);
    var extraIndex = ["te", "ta", "kn", "ml"].indexOf(lang);
    if (!value && extraIndex >= 0 && extra[text]) value = extra[text][extraIndex];
    return value || inferTemplate(text, lang) || null;
  }
  function format(template, values) {
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, function (token, key) {
      return Object.prototype.hasOwnProperty.call(values || {}, key) ? String(values[key]) : token;
    });
  }
  function render(current, state) {
    if (!state || current !== state.rendered) state = { source: current };
    var sourceText = state.source.trim();
    var key = sourceText.replace(/\s+/g, " ");
    var translated = translateString(key, selectedLang);
    state.rendered = translated ? state.source.replace(sourceText, translated) : state.source;
    return state;
  }
  function inferTemplate(source, lang) {
    var count = source.match(/^(\d+) (VOTERS?|VOTES?|Electors Left|Electors)$/);
    if (count) {
      var n = count[1], word = count[2], key;
      if (word === "VOTER" || word === "VOTERS") key = "{count} " + word;
      else if (word === "VOTES") key = "{count} VOTES";
      else if (word === "Electors Left") key = "{count} Electors Left";
      else key = "{count} Electors";
      var t = lookup(key, lang);
      return t ? format(t, {count:n}) : null;
    }
    var id = source.match(/^VOTER ID: (.+)$/);
    if (id) { var idt = lookup("VOTER ID: {id}", lang); return idt ? format(idt, {id:id[1]}) : null; }
    var votes = source.match(/^(\d+) votes counted$/);
    if (votes) { var vt = lookup("{count} votes counted", lang); return vt ? format(vt,{count:votes[1]}) : null; }
    var booth = source.match(/^Booth (.+?) — (.+)$/);
    if (booth) { var bt = lookup("Booth {code} — {name}",lang); return bt ? format(bt,{code:booth[1],name:booth[2]}) : null; }
    var age = source.match(/^(.+) • age (\d+)$/);
    if (age) { var at = lookup("{name} • age {age}",lang); return at ? format(at,{name:age[1],age:age[2]}) : null; }
    return null;
  }

  function renderTemplateElement(el) {
    if (!el || !el.dataset || !el.dataset.vgTemplate) return;
    var values = {};
    try { values = JSON.parse(el.dataset.vgValues || "{}"); } catch (e) {}
    var translated = translateString(el.dataset.vgTemplate, selectedLang) || el.dataset.vgTemplate;
    el.textContent = format(translated, values);
  }

  function excluded(el) {
    return !el || !!el.closest('script,style,noscript,textarea,[data-vg-lang],#vg-lang-toggle,[translate="no"],[class*="material-symbols"],[class*="material-icons"]');
  }
  function translateTitle() {
    var current = document.title;
    if (!titleSource || (originalTitle && current !== originalTitle.rendered)) titleSource = current;
    var state = render(titleSource, originalTitle);
    originalTitle = state;
    if (document.title !== state.rendered) document.title = state.rendered;
  }

  function getLang() {
    try {
      return selectedLang;
    } catch (e) {
      return "en";
    }
  }

  function dict() {
    return (window.VG_DICT && typeof window.VG_DICT === "object") ? window.VG_DICT : {};
  }

  function translateNode(node) {
    if (!node || node.nodeType !== 3 || excluded(node.parentElement)) return;
    if (node.parentElement && node.parentElement.closest("[data-vg-template]")) return;
    var state = render(node.nodeValue, originalText.get(node));
    if (node.parentElement && node.parentElement.hasAttribute("data-vg-template")) state = { source: state.source, rendered: state.source };
    originalText.set(node, state);
    if (node.nodeValue !== state.rendered) node.nodeValue = state.rendered;
  }

  function translateAttrs(el) {
    if (!el || el.nodeType !== 1 || excluded(el)) return;
    var states = originalAttrs.get(el) || {};
    TRANSLATABLE_ATTRS.forEach(function (attr) {
      if (!el.hasAttribute(attr)) { delete states[attr]; return; }
      states[attr] = render(el.getAttribute(attr), states[attr]);
      if (el.getAttribute(attr) !== states[attr].rendered) el.setAttribute(attr, states[attr].rendered);
    });
    originalAttrs.set(el, states);
  }

  function walkTextNodes(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        var tag = p.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEXTAREA") {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    var n;
    while ((n = walker.nextNode())) translateNode(n);
  }

  function walkAttrs(root) {
    if (root.nodeType !== 1) return;
    if (root.hasAttribute && (root.hasAttribute("placeholder") || root.hasAttribute("title") || root.hasAttribute("aria-label"))) {
      translateAttrs(root);
    }
    var selector = TRANSLATABLE_ATTRS.map(function (a) { return "[" + a + "]"; }).join(",");
    var els = root.querySelectorAll ? root.querySelectorAll(selector) : [];
    for (var i = 0; i < els.length; i++) translateAttrs(els[i]);
  }

  function applyToSubtree(root) {
    walkTextNodes(root);
    walkAttrs(root);
  }

  function applyLang() {
    if (!document.body) return;
    try {
      document.documentElement.setAttribute("lang", getLang());
    } catch (e) { /* non-fatal */ }
    // Disconnect while we write, so our own edits never re-trigger the
    // observer (avoids feedback loops / unnecessary re-work).
    if (observer) observer.disconnect();
    applyToSubtree(document.body);
    translateTitle();
    document.querySelectorAll("[data-vg-template]").forEach(renderTemplateElement);
    if (observer) observer.observe(document.body, observerOptions);
    updateToggleUI();
    listeners.forEach(function (fn) {
      try { fn(getLang()); } catch (e) { /* a page listener misbehaving shouldn't break the toggle */ }
    });
    changeListeners.forEach(function (fn) { try { fn(getLang()); } catch (e) {} });
    templateBindings.forEach(function (binding) { binding.render(); });
    if (dialogRestore) { var restore = dialogRestore; dialogRestore = null; restore(); }
  }

  function setLang(lang) {
    lang = languages[lang] ? lang : "en";
    selectedLang = lang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    applyLang();
  }

  function onMutations(mutations) {
    observer.disconnect();
    for (var i = 0; i < mutations.length; i++) {
      var m = mutations[i];
      if (m.type === "characterData") translateNode(m.target);
      if (m.type === "attributes") { translateAttrs(m.target); if (m.target.hasAttribute("data-vg-template")) renderTemplateElement(m.target); }
      for (var j = 0; j < m.addedNodes.length; j++) {
        var node = m.addedNodes[j];
        if (node.nodeType === 3) translateNode(node);
        else if (node.nodeType === 1) { applyToSubtree(node); node.querySelectorAll && node.querySelectorAll("[data-vg-template]").forEach(renderTemplateElement); }
      }
    }
    observer.observe(document.body, observerOptions);
  }

  // The selector belongs to the homepage content, below the site header.
  var toggleEl = null;

  function injectToggle() {
    if (toggleEl || !document.body) return;
    toggleEl = document.createElement("div");
    toggleEl.id = "vg-lang-toggle";
    toggleEl.setAttribute("role", "group");
    toggleEl.setAttribute("aria-label", "Language / भाषा");
    toggleEl.style.cssText = [
      "display:flex", "flex-wrap:wrap", "justify-content:center", "align-items:center", "gap:4px",
      "width:100%", "box-sizing:border-box", "padding:10px 16px", "background:#f3f3f3", "border-bottom:1px solid #e2e2e2",
      "font-family:Inter,system-ui,-apple-system,sans-serif", "font-size:12px",
      "font-weight:700", "user-select:none",
    ].join(";");

    var label = document.createElement("span");
    label.textContent = "Language";
    label.style.cssText = "color:#625e54;margin-right:8px;";
    toggleEl.appendChild(label);

    Object.keys(languages).forEach(function (lang) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.vgLang = lang;
      btn.textContent = languages[lang];
      btn.style.cssText = "border:none;border-radius:4px;cursor:pointer;padding:8px 10px;background:transparent;color:#3a3a3a;line-height:1.2";
      btn.addEventListener("click", function () { setLang(lang); });
      toggleEl.appendChild(btn);
    });

    var main = document.getElementById("main-content");
    if (!main) return;
    main.insertBefore(toggleEl, main.firstChild);
    updateToggleUI();
  }

  function updateToggleUI() {
    if (!toggleEl) return;
    var lang = getLang();
    var buttons = toggleEl.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var active = btn.dataset.vgLang === lang;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.style.background = active ? "#1f6f4a" : "transparent";
      btn.style.color = active ? "#ffffff" : "#3a3a3a";
    }
  }

  function init() {
    if (/\/(?:home|index)(?:\.html)?\/?$/.test(location.pathname) || location.pathname === "/") injectToggle();
    observer = new MutationObserver(onMutations);
    applyLang();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  ["alert", "confirm", "prompt"].forEach(function (method) {
    if (typeof window[method] !== "function") return;
    var nativeDialog = window[method].bind(window);
    window[method] = function (message, defaultValue) {
      var translated = translateString(String(message || ""), selectedLang) || String(message || "");
      return method === "prompt" ? nativeDialog(translated, defaultValue) : nativeDialog(translated);
    };
  });

  window.VG_I18N = {
    getLang: getLang,
    setLang: setLang,
    // A page can register a callback to run extra logic on language change
    // (e.g. re-render a chart's own labels) — optional, nothing in this
    // codebase currently needs it since the DOM-text-matching above covers
    // everything, but it's here for anything unusual added later.
    t: function (source, values) { var template = String(source); return format(translateString(template, selectedLang) || template, values); },
    template: function (source, values) { var template = String(source); return format(translateString(template, selectedLang) || template, values); },
    onChange: function (fn) {
      if (typeof fn === "function") changeListeners.push(fn);
    },
    rememberDialog: function (restore) { if (typeof restore === "function") dialogRestore = restore; },
    bind: function (element, template, values) {
      var binding = { render: function () { if (element && element.isConnected) element.textContent = format(translateString(template, selectedLang) || template, typeof values === "function" ? values() : values); } };
      templateBindings.add(binding); binding.render(); return binding;
    },
    setTemplate: function (element, template, values) {
      if (!element) return;
      element.dataset.vgTemplate = template;
      element.dataset.vgValues = JSON.stringify(values || {});
      renderTemplateElement(element);
    },
  };
})();
