 /**
 * Implements a loader for ToonTalk's JavaScript files 
 * if the URL parameter debugging is set to non-zero the libraries are loaded in their readable (not minified) form
 * Authors: Ken Kahn
 * License: New BSD
 */
 
/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */

(function () {
"use strict";

var loading_please_wait = document.createElement('div');

// need to try ToonTalk/toontalk.js first in case old page with reference to compile/toontalk.js is loading
// but sometimes src is just 'toontalk.js' so need fall back
var this_url = (document.querySelector('script[src*="ToonTalk/toontalk.js"]') ||
                document.querySelector('script[src*="toontalk.js"]')).src;
// following assumes that no URL parameters contain forward slashes
var path_prefix = this_url.substring(0, this_url.lastIndexOf('/')+1);

// Options (issue #427)
// An option such as speak is looked for first in the page's address (e.g. index.html?speak=1),
// then in the address that loaded this file (e.g. <script src="toontalk.js?TOC=1">),
// and then in TOONTALK.DEFAULT_SETTINGS, which a page can set before it loads this file:
//     <script>window.TOONTALK = {DEFAULT_SETTINGS: {puzzle: true}};</script>
// Otherwise the option has its usual value.
// Capitals, hyphens and underscores in names don't matter,
// so no-browser-warning, no_browser_warning and noBrowserWarning are the same option.
// docs/manual/options.html lists them all.
var option_key = function (name) {
    return String(name).toLowerCase().replace(/[-_]/g, '');
};
var options_in = function (query) {
    var options = {};
    query.split('&').forEach(function (part) {
        var equal_sign = part.indexOf('=');
        var key, value;
        if (equal_sign <= 0) {
            return;
        }
        key = option_key(part.substring(0, equal_sign));
        value = part.substring(equal_sign+1);
        try {
            value = decodeURIComponent(value);
        } catch (ignore) {
            // keep it as it is
        }
        if (!options.hasOwnProperty(key)) {
            // the first one counts
            options[key] = value;
        }
    });
    return options;
};
var page_options   = options_in(window.location.search.substring(1));
var script_options = options_in(this_url.indexOf('?') >= 0 ? this_url.substring(this_url.indexOf('?')+1) : '');

var get_default_setting = function (name) {
    // the page's own default (if it has one) from TOONTALK.DEFAULT_SETTINGS
    var defaults = (window.TOONTALK && window.TOONTALK.DEFAULT_SETTINGS) || {};
    var key = option_key(name);
    var value;
    Object.keys(defaults).some(function (default_name) {
        if (option_key(default_name) === key) {
            value = defaults[default_name];
            return true;
        }
    });
    return value;
};

var get_option = function (name, default_value) {
    // the option's value as written (a string) if the page's address or this file's address gives it
    var key = option_key(name);
    var value;
    if (page_options.hasOwnProperty(key)) {
        return page_options[key];
    }
    if (script_options.hasOwnProperty(key)) {
        return script_options[key];
    }
    value = get_default_setting(name);
    return value === undefined ? default_value : value;
};

var get_boolean_option = function (name, default_value) {
    // 0, false, no, off and nothing count as false; any other value as true
    var value = get_option(name);
    if (value === undefined || value === null) {
        return default_value;
    }
    if (typeof value === 'string') {
        return !/^\s*(0|false|no|off|)\s*$/i.test(value);
    }
    return !!value;
};

var get_numeric_option = function (name, default_value) {
    var value = parseFloat(get_option(name));
    return isNaN(value) ? default_value : value;
};

if (!get_boolean_option('no_browser_warning', true)) {
    if (window.navigator.userAgent.indexOf("MSIE") >= 0) {
        window.alert("This program does not work well on the Internet Explorer browser. " +
                     "It has been well-tested on Chrome, FireFox, and Edge. " +
                     "It may run OK on Safari. " +
                     "To avoid seeing this warning in the future add &no-browser-warning=1 to the URL.");
    } else if (window.navigator.userAgent.indexOf("Safari") >= 0 && window.navigator.userAgent.indexOf("Mobile") >= 0) {
        window.alert("This program has not been tested on the Safari Mobile browser. " +
                     "It has been well-tested on Chrome, FireFox, and Edge. " +
                     "If you encounter problems please change the browser. "+
                     "To avoid seeing this warning in the future add &no-browser-warning=1 to the URL.");
    }
}

// TOONTALK_URL is where the scripts, sounds, css, images, etc live
window.TOONTALK = {TOONTALK_URL: path_prefix,
                   // can't see through your finger so offset dragee
                   // here so people can easily customise this (diffrent devices, fingers, etc.)
                   USABILITY_DRAG_OFFSET: {x: 0,
                                           y: 0},
                   // following needed since window.navigator.onLine was true even after disconnecting from the net
                   RUNNING_LOCALLY: false,// stopped supporting this //this_url.indexOf("file://") === 0 || this_url.indexOf("http://localhost") === 0,
                   CHROME_APP: path_prefix.indexOf("chrome-extension") === 0,
                   // the page's own defaults (if it set any before loading this file) -- see Options above
                   DEFAULT_SETTINGS: (window.TOONTALK && window.TOONTALK.DEFAULT_SETTINGS) || {},
                   get_option:          get_option,
                   get_boolean_option:  get_boolean_option,
                   get_numeric_option:  get_numeric_option,
                   get_default_setting: get_default_setting
                  };

// Programs saved in the browser are compressed (issue #347) since browsers limit a site to about 5 million characters.
// This isn't done by the browser's CompressionStream because that takes a while to answer
// and the last save happens while the page is closing.
// Earlier text that is the same is referred to by how far back it was and how long it is (like zip)
// and then the pieces are coded by how likely each was so far (a binary range coder like that of LZMA).
// This is here and not in a file of its own since report_secrets below needs it even if nothing else has loaded.
var compressed_prefix = "toontalk-compressed-1:";

var compression_model = function () {
    // how likely each bit is to be 0 -- out of 2048
    var likelihoods = function (size) {
        var result = new Uint16Array(size);
        var i;
        for (i = 0; i < size; i++) {
            result[i] = 1024;
        }
        return result;
    };
    return {is_repeat: likelihoods(2),         // depends upon whether the last piece was a repeat
            literal:   likelihoods(256*256),   // a byte -- depends upon the byte before it
            length:    likelihoods(2*32),      // how many bits in the length of a repeat -- depends upon the last piece
            distance:  likelihoods(4*32),      // how many bits in how far back it is -- depends upon the length
            low_bits:  likelihoods(4*32*16)};  // the last few bits of how far back it is
};

var compress_string = function (string) {
    var bytes = new Uint8Array(string.length*3);
    var size = 0;
    var model = compression_model();
    var output = [];
    // the range coder
    var low = 0;
    var range = 0xFFFFFFFF;
    var cache = 0;
    var cache_size = 1;
    var shift_low = function () {
        var carry;
        if (low < 0xFF000000 || low > 0xFFFFFFFF) {
            carry = low > 0xFFFFFFFF ? 1 : 0;
            do {
                output.push((cache+carry) & 0xFF);
                cache = 0xFF;
                cache_size--;
            } while (cache_size > 0);
            cache = Math.floor(low/0x1000000) & 0xFF;
        }
        cache_size++;
        low = (low%0x1000000)*256;
    };
    var put_bit = function (likelihoods, index, bit) {
        var likelihood = likelihoods[index];
        var bound = (range >>> 11)*likelihood;
        if (bit) {
            low += bound;
            range -= bound;
            likelihoods[index] = likelihood-(likelihood >> 5);
        } else {
            range = bound;
            likelihoods[index] = likelihood+((2048-likelihood) >> 5);
        }
        while (range < 0x1000000) {
            range = (range*256) >>> 0;
            shift_low();
        }
    };
    var put_plain_bits = function (value, count) {
        while (count > 0) {
            count--;
            range = range >>> 1;
            if ((value >>> count) & 1) {
                low += range;
            }
            while (range < 0x1000000) {
                range = (range*256) >>> 0;
                shift_low();
            }
        }
    };
    var put_bits = function (likelihoods, start, value, count) {
        var node = 1;
        var bit;
        while (count > 0) {
            count--;
            bit = (value >>> count) & 1;
            put_bit(likelihoods, start+node, bit);
            node = node*2+bit;
        }
    };
    var put_distance = function (distance, length_kind) {
        var kind = 31-Math.clz32(distance);
        put_bits(model.distance, length_kind*32, kind, 5);
        if (kind > 4) {
            put_plain_bits((distance >>> 4) & ((1 << (kind-4))-1), kind-4);
            put_bits(model.low_bits, (length_kind*32+kind)*16, distance & 15, 4);
        } else {
            put_plain_bits(distance & ((1 << kind)-1), kind);
        }
    };
    // where the same 4 bytes were seen before
    var last_seen = new Int32Array(65536).fill(-1);
    var seen_before_that;
    var hash = function (i) {
        return (Math.imul(bytes[i] | bytes[i+1] << 8 | bytes[i+2] << 16 | bytes[i+3] << 24, 0x9E3779B1) >>> 16);
    };
    var remember = function (i) {
        var h;
        if (i+3 < size) {
            h = hash(i);
            seen_before_that[i] = last_seen[h];
            last_seen[h] = i;
        }
    };
    var after_repeat = 0;
    var i, code, candidate, tries, length, best_length, best_distance, limit, kind;
    // characters above 254 (e.g. of other alphabets) become 255 followed by two bytes
    for (i = 0; i < string.length; i++) {
        code = string.charCodeAt(i);
        if (code < 255) {
            bytes[size++] = code;
        } else {
            bytes[size++] = 255;
            bytes[size++] = code >> 8;
            bytes[size++] = code & 255;
        }
    }
    seen_before_that = new Int32Array(size);
    put_plain_bits(size >>> 16, 16);
    put_plain_bits(size & 0xFFFF, 16);
    i = 0;
    while (i < size) {
        best_length = 0;
        if (i+3 < size) {
            candidate = last_seen[hash(i)];
            limit = Math.min(65535, size-i);
            tries = 48;
            while (candidate >= 0 && tries > 0 && best_length < 258) {
                if (bytes[candidate+best_length] === bytes[i+best_length]) {
                    length = 0;
                    while (length < limit && bytes[candidate+length] === bytes[i+length]) {
                        length++;
                    }
                    if (length > best_length) {
                        best_length = length;
                        best_distance = i-candidate;
                    }
                    if (length === limit) {
                        break;
                    }
                }
                candidate = seen_before_that[candidate];
                tries--;
            }
        }
        if (best_length >= 4 && !(best_length === 4 && best_distance > 4096)) {
            put_bit(model.is_repeat, after_repeat, 1);
            kind = 31-Math.clz32(best_length);
            put_bits(model.length, after_repeat*32, kind, 4);
            put_plain_bits(best_length & ((1 << kind)-1), kind);
            put_distance(best_distance, Math.min(3, kind-2));
            after_repeat = 1;
            while (best_length > 0) {
                remember(i);
                i++;
                best_length--;
            }
        } else {
            put_bit(model.is_repeat, after_repeat, 0);
            put_bits(model.literal, (i > 0 ? bytes[i-1] : 0)*256, bytes[i], 8);
            after_repeat = 0;
            remember(i);
            i++;
        }
    }
    for (i = 0; i < 5; i++) {
        shift_low();
    }
    // 15 bits in each character and none of them special (e.g. half of a surrogate pair)
    return compressed_prefix + (function () {
        var characters = [];
        var parts = [];
        var bits = 0;
        var bit_count = 0;
        var add = function (value) {
            characters.push(value+32);
            if (characters.length === 8192) {
                parts.push(String.fromCharCode.apply(null, characters));
                characters = [];
            }
        };
        output.forEach(function (byte) {
            bits = (bits << 8) | byte;
            bit_count += 8;
            if (bit_count >= 15) {
                bit_count -= 15;
                add((bits >>> bit_count) & 0x7FFF);
                bits = bits & ((1 << bit_count)-1);
            }
        });
        if (bit_count > 0) {
            add((bits << (15-bit_count)) & 0x7FFF);
        }
        parts.push(String.fromCharCode.apply(null, characters));
        return parts.join("");
    }());
};

var decompress_string = function (string) {
    // returns string itself if it wasn't compressed
    var position = compressed_prefix.length;
    var bits = 0;
    var bit_count = 0;
    var next_byte = function () {
        if (bit_count < 8) {
            bits = (bits << 15) | (position < string.length ? string.charCodeAt(position)-32 : 0);
            position++;
            bit_count += 15;
        }
        bit_count -= 8;
        return (bits >>> bit_count) & 0xFF;
    };
    var model = compression_model();
    var range = 0xFFFFFFFF;
    var code = 0;
    var get_bit = function (likelihoods, index) {
        var likelihood = likelihoods[index];
        var bound = (range >>> 11)*likelihood;
        var bit;
        if (code < bound) {
            range = bound;
            likelihoods[index] = likelihood+((2048-likelihood) >> 5);
            bit = 0;
        } else {
            code -= bound;
            range -= bound;
            likelihoods[index] = likelihood-(likelihood >> 5);
            bit = 1;
        }
        while (range < 0x1000000) {
            range = (range*256) >>> 0;
            code = ((code*256) >>> 0)+next_byte();
        }
        return bit;
    };
    var get_plain_bits = function (count) {
        var value = 0;
        while (count > 0) {
            count--;
            range = range >>> 1;
            value = value*2;
            if (code >= range) {
                code -= range;
                value++;
            }
            while (range < 0x1000000) {
                range = (range*256) >>> 0;
                code = ((code*256) >>> 0)+next_byte();
            }
        }
        return value;
    };
    var get_bits = function (likelihoods, start, count) {
        var node = 1;
        var i;
        for (i = 0; i < count; i++) {
            node = node*2+get_bit(likelihoods, start+node);
        }
        return node-(1 << count);
    };
    var get_distance = function (length_kind) {
        var kind = get_bits(model.distance, length_kind*32, 5);
        if (kind > 4) {
            return (1 << kind)+get_plain_bits(kind-4)*16+get_bits(model.low_bits, (length_kind*32+kind)*16, 4);
        }
        return (1 << kind)+get_plain_bits(kind);
    };
    var after_repeat = 0;
    var damaged = function () {
        throw new Error("What was saved is damaged.");
    };
    var i, size, bytes, kind, length, distance, characters, parts;
    if (typeof string !== 'string' || string.substring(0, compressed_prefix.length) !== compressed_prefix) {
        return string;
    }
    for (i = 0; i < 5; i++) {
        code = ((code*256) >>> 0)+next_byte();
    }
    size = get_plain_bits(16)*65536+get_plain_bits(16);
    if (size > string.length*65536) {
        damaged();
    }
    bytes = new Uint8Array(size);
    i = 0;
    while (i < size) {
        if (position > string.length+4) {
            damaged(); // the end is missing
        }
        if (get_bit(model.is_repeat, after_repeat)) {
            kind = get_bits(model.length, after_repeat*32, 4);
            length = (1 << kind)+get_plain_bits(kind);
            distance = get_distance(Math.max(0, Math.min(3, kind-2)));
            if (distance > i || i+length > size) {
                damaged();
            }
            while (length > 0) {
                bytes[i] = bytes[i-distance];
                i++;
                length--;
            }
            after_repeat = 1;
        } else {
            bytes[i] = get_bits(model.literal, (i > 0 ? bytes[i-1] : 0)*256, 8);
            i++;
            after_repeat = 0;
        }
    }
    characters = [];
    parts = [];
    i = 0;
    while (i < size) {
        if (bytes[i] === 255) {
            characters.push(bytes[i+1]*256+bytes[i+2]);
            i += 3;
        } else {
            characters.push(bytes[i]);
            i++;
        }
        if (characters.length === 8192) {
            parts.push(String.fromCharCode.apply(null, characters));
            characters = [];
        }
    }
    parts.push(String.fromCharCode.apply(null, characters));
    return parts.join("");
};

window.TOONTALK.compress_string   = compress_string;
window.TOONTALK.decompress_string = decompress_string;

var reason_unable_to_run = function () {
    // tests on browserstack.com seem to indicate Chrome 31+, FireFox 14+, IE11, Safari 6.2+, Opera 15+
    var is_browser_of_type = function (type) {
        // type can be "MSIE", "Firefox", "Safari", "Chrome", "Opera"
        return window.navigator.userAgent.indexOf(type) >= 0;
    };
    var version_number = function (browser_name) {
        var version_start = window.navigator.userAgent.indexOf(browser_name + "/");
        var version_end, version;
        if (version_start >= 0) {
            version_start += browser_name.length+1;
            version_end = window.navigator.userAgent.indexOf(".", version_start);
            version_end = window.navigator.userAgent.indexOf(".", version_end+1);
            // ignore all but first decimal point in version string
            if (version_end >= 0) {
                return +window.navigator.userAgent.substring(version_start, version_end);
            }
        }
    };
    if (is_browser_of_type("MSIE")) {
        // see https://msdn.microsoft.com/en-us/library/ms537503(v=vs.85).aspx
        return "The only version of Internet Explorer that can run ToonTalk is 11.";
    }
    if (is_browser_of_type("Chrome")) {
        // see https://developer.chrome.com/multidevice/user-agent
        var version = version_number("Chrome");
        if (version && version < 31) {
            return "The oldest version of Chrome that can run ToonTalk is 31. Your version is " + version;
        }
    }
    if (is_browser_of_type("FireFox")) {
        // see https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/User-Agent/Firefox
        var version = version_number("FireFox");
        if (version && version < 14) {
            return "The oldest version of FireFox that can run ToonTalk is 14. Your version is " + version;
        }
    }
    if (is_browser_of_type("Safari")) {
        var version = version_number("Version");
        if (version && version <= 6) {
            return "The Safari version 6 and lower cannot run ToonTalk. Your version is " + version;
        }
    }
    if (is_browser_of_type("Opera")) {
        return "Opera version 12 and below cannot run ToonTalk. Version 15 and above work fine.";
    }
};

var log_errors = !TOONTALK.RUNNING_LOCALLY;

if (reason_unable_to_run()) {
    if (window.confirm(reason_unable_to_run() + " Do you want to exit?")) {
        window.location.assign("docs/browser-requirements.html");
    } else {
        log_errors = false;
    }
}

if (TOONTALK.TOONTALK_URL.indexOf("http:") === 0 && !TOONTALK.RUNNING_LOCALLY) {
    // no point asking if this comes from the user's own computer since there is rarely an HTTPS version there (issue #163)
    if (!/^(localhost|.*\.localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname) &&
        window.confirm("You are using a URL that begins with 'http:'. ToonTalk runs better if the URL starts with 'https:'. " +
                       "OK to reload with HTTPS?")) {
        window.location.replace("https" + window.location.href.substring(4));
    }
    log_errors = false;
}

// ERROR REPORTS, ASKED FOR FIRST (Ken, 29 Nov 2026; the same design as ToonTalk in WebAssembly,
// ToonTalk 3D and Ani). This used to load Raven, Sentry's old client, which sent every error
// without asking. Now when ToonTalk runs into an error a small notice asks whether to send Ken
// a report. Nothing is sent unless the visitor presses Send: Sentry's script is not even fetched
// before then. A report has the error, where in ToonTalk's code it happened, the page and the
// browser -- with every value this site keeps in the browser (saved work, settings, keys) and
// whatever is typed in the page's boxes taken out. On only on toontalk.github.io (log_errors).
var report_DSN = 'https://b58cd20d39f14d9dad94aaa904a94adc@sentry.io/131294'; // Ken's toontalk project in Sentry (public; it only accepts reports)
var report_SDK = {src:       'https://browser.sentry-cdn.com/10.50.0/bundle.min.js',
                  integrity: 'sha384-9cVKNfUSoIRWDL3QQHe0fgJboGyb51IyiAv8x+KeuylA5GArkSaqyGFFm14hqajd'};
var report_key = 'ToonTalk_report'; // 'never' after "Don't ask again" (privacy.html undoes it)
var report = {sdk: null, consent: {}, held: [], open: false, sent: 0};

var report_on = function () {
    if (window.__reportOn) {
        return true; // for checks
    }
    if (!log_errors || window.location.hostname !== 'toontalk.github.io') {
        return false;
    }
    try {
        return window.top === window || window.top.location.hostname === window.location.hostname;
    } catch (e) {
        return false;
    }
};

var report_never = function () {
    try {
        return window.localStorage.getItem(report_key) === 'never';
    } catch (e) {
        return false;
    }
};

var report_sentry = function () {
    if (window.__sentryStub) {
        return Promise.resolve(window.__sentryStub); // a check's stand-in
    }
    if (!report.sdk) {
        report.sdk = new Promise(function (resolve) {
            var script = document.createElement('script');
            script.src = report_SDK.src;
            script.integrity = report_SDK.integrity;
            script.crossOrigin = 'anonymous';
            script.onload = function () {
                var S = window.Sentry;
                try {
                    S.init({dsn: report_DSN, sendDefaultPii: false, defaultIntegrations: false, sendClientReports: false,
                            maxBreadcrumbs: 0, integrations: [S.linkedErrorsIntegration()], // no handlers of its own
                            beforeBreadcrumb: function () { return null; },
                            beforeSend: report_scrubbed,
                            initialScope: {tags: {app: 'toontalk-reborn', page: window.location.pathname}}});
                    resolve(S);
                } catch (e) {
                    resolve(null);
                }
            };
            script.onerror = function () {
                resolve(null);
            };
            document.head.appendChild(script);
        });
    }
    return report.sdk;
};

// keep an error, and ask about it
var report_error = function (error, where) {
    var e, i;
    if (!error || !report_on() || report_never()) {
        return;
    }
    if (error instanceof Error) {
        e = error;
    } else {
        // e.g. a message given to UTILITIES.report_internal_error: this Error's stack says who gave it
        try {
            e = new Error(typeof error === 'string' ? error : JSON.stringify(error));
        } catch (e2) {
            e = new Error(String(error));
        }
        // start the stack at the caller, not at this reporting code
        try {
            e.stack = String(e.stack).split('\n').filter(function (line) { return !/report_error/.test(line); }).join('\n');
        } catch (e3) {
            // a browser whose stacks can't be changed
        }
    }
    // a browser's own noise, and a script of somebody else's with nothing to show
    if (/ResizeObserver loop|^Script error\.?$/.test(e.message || '')) {
        return;
    }
    if (where) {
        e.__where = where;
    }
    // the same error twice is one report, and a page in trouble asks about at most ten
    for (i = 0; i < report.held.length; i++) {
        if (report.held[i].message === e.message && report.held[i].stack === e.stack) {
            return;
        }
    }
    if (report.held.length >= 10) {
        return;
    }
    report.held.push(e);
    report_ask();
};
window.TOONTALK.report_error = function (error, where) {
    try {
        report_error(error, where);
    } catch (ignore) {
        // never let reporting add an error of its own
    }
};
window.addEventListener('error', function (event) {
    window.TOONTALK.report_error(event.error || event.message);
});
window.addEventListener('unhandledrejection', function (event) {
    window.TOONTALK.report_error(event.reason, 'a promise');
});

// WHAT MUST NEVER LEAVE: every value this browser keeps for the site (and every string inside one
// kept as JSON -- saved work is), and whatever is typed in the page's boxes; longest first
var report_secrets = function () {
    var out = {};
    var add = function (value, least) {
        if (typeof value === 'string' && value.trim().length >= (least || 12)) {
            out[value.trim()] = true;
        }
    };
    var leaves = function (x) {
        if (typeof x === 'string') {
            add(x);
        } else if (x && typeof x === 'object') {
            Object.keys(x).forEach(function (k) { leaves(x[k]); });
        }
    };
    var k, value;
    try {
        for (k = 0; k < window.localStorage.length; k++) {
            value = window.localStorage.getItem(window.localStorage.key(k));
            add(value);
            try {
                value = decompress_string(value);
                add(value);
                leaves(JSON.parse(value));
            } catch (e) {
                // not JSON
            }
        }
    } catch (e) {
        // no localStorage here
    }
    Array.prototype.forEach.call(document.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=password], input[type=search], input[type=url], input[type=email], input[type=number]'),
                                 function (input) { add(input.value, 4); });
    return Object.keys(out).sort(function (a, b) { return b.length - a.length; });
};
// and anything shaped like an AI key, wherever it came from
var report_key_shapes = /\b(sk-[A-Za-z0-9_-]{12,}|sk-ant-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,})/g;
var report_scrub_out = function (x, hide) {
    if (typeof x === 'string') {
        return hide.reduce(function (text, h) { return text.split(h).join('[removed]'); }, x).replace(report_key_shapes, '[removed]');
    }
    if (Array.isArray(x)) {
        return x.map(function (y) { return report_scrub_out(y, hide); });
    }
    if (x && typeof x === 'object') {
        Object.keys(x).forEach(function (k) { x[k] = report_scrub_out(x[k], hide); });
    }
    return x;
};
// what a report of an error has in it, as it will be sent (and shown before it is)
var report_of = function (e) {
    var r = {error: (e.name || 'Error') + ': ' + e.message};
    if (e.__where) {
        r.during = e.__where;
    }
    r.where = String(e.stack || '').split('\n').slice(1, 13).map(function (line) { return line.trim(); }).filter(Boolean);
    r.page = window.location.origin + window.location.pathname;
    r.browser = window.navigator.userAgent;
    return report_scrub_out(r, report_secrets());
};
// Sentry's beforeSend: only what the visitor sent (its consent noted when they pressed Send),
// with no user, no breadcrumbs, the page's address without its query, and no kept value
// anywhere in it. Anything else is dropped.
var report_scrubbed = function (event) {
    var consent = event.extra && event.extra.consent;
    if (!(event.tags && event.tags.kind === 'error-sent-by-visitor' && consent && report.consent[consent])) {
        return null;
    }
    delete report.consent[consent];
    delete event.user;
    delete event.breadcrumbs;
    delete event.extra.consent;
    event.request = {url: window.location.origin + window.location.pathname, headers: {'User-Agent': window.navigator.userAgent}};
    return report_scrub_out(event, report_secrets());
};
// THE NOTICE: small, bottom right, gone once answered. Built from text nodes, never markup.
var report_ask = function () {
    var box, n, p, details, summary, pre, note, row, button;
    if (!report.held.length || report_never()) {
        return;
    }
    if (!document.body) {
        document.addEventListener('DOMContentLoaded', report_ask);
        return;
    }
    box = document.getElementById('toontalk-report-ask');
    if (!box) {
        box = document.createElement('div');
        box.id = 'toontalk-report-ask';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-label', 'Report an error to Ken');
        box.style.cssText = 'position:fixed;bottom:14px;right:14px;width:360px;max-width:92vw;z-index:2147483000;box-sizing:border-box;' +
                            'padding:12px 14px;border-radius:10px;background:#fffdf5;border:1px solid #b9ad84;color:#2b2716;text-align:left;' +
                            'box-shadow:0 6px 24px rgba(0,0,0,.25);font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;' +
                            'display:flex;flex-direction:column;gap:8px';
        document.body.appendChild(box);
    }
    n = report.held.length;
    box.textContent = '';
    p = document.createElement('div');
    p.textContent = (n > 1 ? 'ToonTalk ran into ' + n + ' errors.' : 'ToonTalk ran into an error.') +
                    ' Send a report to Ken, without your work or your name?';
    details = document.createElement('details');
    summary = document.createElement('summary');
    summary.textContent = 'What would be sent';
    summary.style.cursor = 'pointer';
    pre = document.createElement('pre');
    pre.style.cssText = 'max-height:180px;overflow:auto;white-space:pre-wrap;font-size:11px;margin:6px 0 0;color:#4a4430;background:none;border:0;padding:0';
    pre.textContent = JSON.stringify(report.held.map(report_of), null, 2);
    note = document.createElement('div');
    note.style.cssText = 'font-size:12px;color:#6b6450;margin-top:4px';
    note.textContent = 'Sent to Ken\u2019s error reports (Sentry) only if you press Send: nothing about you, and nothing ToonTalk keeps in your browser.';
    details.appendChild(summary);
    details.appendChild(pre);
    details.appendChild(note);
    row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center';
    button = function (label, what) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.setAttribute('data-report', what);
        b.style.cssText = 'font:inherit;cursor:pointer;border-radius:7px;padding:4px 12px;border:1px solid #b9ad84;' +
                          (what === 'send' ? 'background:#2f6b43;color:#fff;border-color:#2f6b43' : 'background:#fff;color:inherit');
        b.onclick = function () { report_answer(what); };
        return b;
    };
    row.appendChild(button('Send', 'send'));
    row.appendChild(button('Don\u2019t send', 'no'));
    row.appendChild(button('Don\u2019t ask again', 'never'));
    box.appendChild(p);
    box.appendChild(details);
    box.appendChild(row);
    box.style.display = 'flex';
    report.open = true;
};
var report_answer = function (what) {
    var box = document.getElementById('toontalk-report-ask');
    var held = report.held.splice(0);
    var message, link;
    report.open = false;
    if (what === 'never') {
        try {
            window.localStorage.setItem(report_key, 'never');
        } catch (e) {
            // can't remember it
        }
        if (box) {
            box.textContent = '';
            message = document.createElement('div');
            message.textContent = 'You won\u2019t be asked again in this browser. To change that, see ';
            link = document.createElement('a');
            link.href = path_prefix + 'privacy.html';
            link.textContent = 'ToonTalk\u2019s privacy page';
            message.appendChild(link);
            message.appendChild(document.createTextNode('.'));
            box.appendChild(message);
            setTimeout(function () { if (!report.open) { box.style.display = 'none'; } }, 8000);
        }
        return Promise.resolve();
    }
    if (what !== 'send') {
        if (box) {
            box.style.display = 'none';
        }
        return Promise.resolve();
    }
    if (box) {
        box.textContent = 'Sending\u2026';
    }
    return report_sentry().then(function (S) {
        if (!S) {
            return false;
        }
        held.forEach(function (error) {
            var consent = Date.now() + '-' + Math.random().toString(36).slice(2);
            report.consent[consent] = true;
            S.withScope(function (scope) {
                scope.setTag('kind', 'error-sent-by-visitor');
                if (error.__where) {
                    scope.setTag('during', error.__where);
                }
                scope.setExtras({consent: consent});
                S.captureException(error);
            });
        });
        return S.flush(5000).catch(function () { return false; });
    }).then(function (sent) {
        if (sent) {
            report.sent += held.length;
        }
        // (unless another error came while it was sent, and is being asked about)
        if (box && !report.open) {
            box.textContent = sent ? 'Sent. Thank you \u2014 Ken will see it with ToonTalk\u2019s other reports.' : 'It couldn\u2019t be sent from here just now.';
            setTimeout(function () { if (!report.open) { box.style.display = 'none'; } }, 4000);
        }
    });
};
// for checks: what is held, and the scrubbing Sentry would be handed
window.TOONTALK.report = {state: function () { return {on: report_on(), held: report.held.length, open: report.open, sent: report.sent}; },
                          scrub: report_scrubbed};

var debugging = get_boolean_option('debugging', false);

var together = get_boolean_option('together', false);

var add_css = function (URL, local_URL) {
    var css;
    if (no_need_to_load_css) {
        return;
    }
    css = document.createElement('link');
    css.rel   = 'stylesheet';
    css.media = 'all';
    if (URL.indexOf("https:") >= 0) {
        css.href = URL;
        if (local_URL) {
            css.addEventListener('error', function () {
                add_css(local_URL);
            });
        }
    } else {
        css.href = path_prefix + URL; 
    }
    document.head.appendChild(css);
}

setTimeout(function () {
    // delay this so that typically document.body is defined but test just in case
    if (document.body) {
        loading_please_wait.innerHTML = "<b>Loading. Please wait...</b>";
        document.body.appendChild(loading_please_wait);
    }
});

add_css('libraries/jquery-ui-1.13.2/jquery-ui.min.css'); 
add_css('https://cdn.datatables.net/1.13.6/css/jquery.dataTables.min.css', 'libraries/DataTables-1.10.13/media/css/jquery.dataTables.min.css');
add_css('toontalk.css');

// <link rel="shortcut icon" href="../../images/favicon.ico" />
var icon = document.createElement('link');
icon.rel  = 'shortcut icon';
icon.href = path_prefix + 'images/favicon.ico';
document.head.appendChild(icon);

var file_names;
var library = function (minified, readable) {
    // with debugging=1 load the readable version of a library so it is easier to step through (issue #441)
    return debugging ? readable : minified;
};
if (true) { // was if(debugging) but needed to update JQuery UI and compilation isn't worth reviving
    file_names = [library("https://ajax.googleapis.com/ajax/libs/jquery/3.4.0/jquery.min.js",
                          "https://ajax.googleapis.com/ajax/libs/jquery/3.4.0/jquery.js"),
                  library("https://ajax.googleapis.com/ajax/libs/jqueryui/1.13.2/jquery-ui.min.js",
                          "https://ajax.googleapis.com/ajax/libs/jqueryui/1.13.2/jquery-ui.js"),
                  library("https://cdn.datatables.net/1.13.6/js/jquery.dataTables.min.js",
                          "https://cdn.datatables.net/1.13.6/js/jquery.dataTables.js"),
                  library("libraries/rationaljs.js",
                          "libraries/rationaljs-readable.js"),
                  // (Raven, Sentry's old client, was loaded here: error reports are now asked for first, above)
                  "support/initial.js",
                  "support/functions.js",
                  "primitives/widget.js",
                  "primitives/number.js",
                  "primitives/robot.js",
                  "primitives/box.js",
                  "primitives/element.js",
                  "primitives/bird.js",
                  "primitives/scale.js",
                  "primitives/sensor.js",
                  "primitives/backside.js",
                  "primitives/frontside.js",
                  "tools/tool.js",
                  "tools/wand.js",
                  "tools/vacuum.js",
                  "support/robot_actions.js",
                  "support/robot_action.js",
                  "support/path.js",
                  "support/run_queue.js",
                  "support/display_updates.js",
                  "support/settings.js",
                  // (support/publish.js and support/google_drive.js were loaded here: saving and publishing
                  //  to Google Drive stopped working and were removed -- issue #556)
                  "support/utilities.js",
                  "https://ecraft2learn.github.io/ai/ecraft2learn.js", 
//                   "https://www.dropbox.com/static/api/2/dropins.js", // handled below -- partial support for saving to DropBox
                  // following enables JQuery UI resize handles to respond to touch
//                   "libraries/jquery.ui.touch-punch.min.js"
                  ];
} else {
    file_names = ["https://ajax.googleapis.com/ajax/libs/jquery/3.4.0/jquery.min.js",
                  "compile/compiled_toontalk.js",
                  // following caused errors when added to compiled_toontalk due to ta-in entry
                  "https://ecraft2learn.github.io/ai/ecraft2learn.js",
//                   "https://www.dropbox.com/static/api/2/dropins.js",  // handled below -- partial support for saving to DropBox
                  // following enables JQuery UI resize handles to respond to touch
                  // Note that including this in the closure compiler resulted in errors
                  "libraries/jquery.ui.touch-punch.min.js"];
}

if (together) {
    window.TogetherJSConfig_cloneClicks = true;
    file_names.push("https://togetherjs.com/togetherjs-min.js");
}

var local_replacements =
    // needed for running off-line
    {"https://ajax.googleapis.com/ajax/libs/jquery/3.4.0/jquery.min.js":       "libraries/jquery_3.4.0_jquery.min.js",
     "https://ajax.googleapis.com/ajax/libs/jquery/3.4.0/jquery.js":           "libraries/jquery_3.4.0_jquery.min.js",
     "https://ajax.googleapis.com/ajax/libs/jqueryui/1.13.2/jquery-ui.min.js": "libraries/jquery-ui-1.13.2/jquery-ui.min.js",
     "https://ajax.googleapis.com/ajax/libs/jqueryui/1.13.2/jquery-ui.js":     "libraries/jquery-ui-1.13.2/jquery-ui.js",
     "https://cdn.datatables.net/1.13.6/js/jquery.dataTables.min.js":          "libraries/DataTables-1.10.13/media/js/jquery.dataTables.min.js",
     "https://cdn.datatables.net/1.13.6/js/jquery.dataTables.js":              "libraries/DataTables-1.10.13/media/js/jquery.dataTables.js"};

var unable_to_start = function (file_name) {
    // "Loading. Please wait..." used to stay there forever (issue #163)
    var show = function () {
        loading_please_wait.innerHTML =
            "<div style='max-width: 600px; margin: 20px; padding: 16px; font: 18px sans-serif; background: #fffbe6; border: 2px solid #b45309; border-radius: 10px;'>" +
            "<p style='margin-top: 0'><b>Sorry, ToonTalk couldn't start.</b></p>" +
            "<p>One of its files (<span></span>) couldn't be loaded. Check that you are connected to the Internet and then <a href=''>try again</a>.</p>" +
            "<p style='margin-bottom: 0'>You can also use ToonTalk without a connection. When you are next connected " +
            "<a href='https://github.com/ToonTalk/ToonTalk/archive/refs/heads/master.zip'>download all of it</a> (a ZIP file of about 45 MB), " +
            "unpack it, and open the file index.html. " +
            "If this keeps happening please <a href='https://github.com/ToonTalk/ToonTalk/issues' target='_blank' rel='noopener'>tell us</a>.</p></div>";
        loading_please_wait.querySelector('span').textContent = file_name;
        loading_please_wait.querySelector('a').href = window.location.href;
        document.body.appendChild(loading_please_wait);
    };
    if (document.body) {
        show();
    } else {
        document.addEventListener('DOMContentLoaded', show);
    }
};

var files_tried_again = {};

var load_file = function (index, offline) {
                   var script = document.createElement("script");
                   var file_name = file_names[index];
                   var load_next_file = 
                       function () {
                           index++;
                           if (index < file_names.length) {
                               load_file(index, offline);
                           } else {
                               if (log_errors) {
                                   if (typeof initialize_toontalk !== "function") {
                                       window.TOONTALK.report_error("initialize_toontalk not defined. Probably error loading scripts.", 'loading');
                                       alert("ToonTalk was not loaded properly. Some script files missing. See console for details.");
                                       return;
                                   }
                               }
                               initialize_toontalk();
                               // delay the following since its addition was delayed as well
                               setTimeout(function () {
                                   $(loading_please_wait).remove();
                               });
                           }
                   };
                   if (!file_name) {
                       load_next_file();
                       return;
                   }
                   if (file_name.indexOf("http") >= 0) {
                       if ((!offline && !TOONTALK.CHROME_APP) ||
                           get_boolean_option('remote_storage', false) ||
                           file_name === "https://ecraft2learn.github.io/ai/ecraft2learn.js") {
                           // Chrome App complains:
                           // Refused to load the script 'https://ajax.googleapis.com/ajax/libs/jquery/3.1.1/jquery.min.js' because it violates the following Content Security Policy directive: ...
                           // if remote_storage is set then want to connect to remote storage even though running localhost 
                           // ecraft2learn.js contains lots of Unicode that Tomcat's localhost serves incorrectly
                           script.src = file_name;
                       } else if (local_replacements[file_name]) {
                           script.src = path_prefix + local_replacements[file_name];
                       } else {
                           // ignore it
                           load_next_file();
                           return;
                       }
                   } else {
                       script.src = path_prefix + file_name;
                   }
                   script.addEventListener('load', load_next_file);
                   script.addEventListener('error', function (event) {
                       // note that ToonTalk's own files usually also come from an https address
                       var from_elsewhere = file_name.indexOf("http") >= 0;
                       if (from_elsewhere && !local_replacements[file_name]) {
                           // ToonTalk can start without it, e.g. ecraft2learn.js is only for speech (issue #163)
                           console.error("Couldn't load " + script.src);
                           load_next_file();
                       } else if (from_elsewhere && !offline) {
                           // try again with local file
                           load_file(index, true);
                       } else if (!files_tried_again[file_name]) {
                           // the connection may have been lost only briefly
                           files_tried_again[file_name] = true;
                           setTimeout(function () {
                                          load_file(index, offline);
                                      },
                                      1000);
                       } else {
                           console.error(event);
                           window.TOONTALK.report_error("Couldn't load " + script.src, 'loading');
                           unable_to_start(file_name);
                       }
                   });
                   document.head.appendChild(script);
               };

var no_need_to_load_css = get_boolean_option('no_need_to_load_css', false);

var table_of_contents = get_boolean_option('toc', false);

if (table_of_contents) {
    // Following based upon http://solidgone.org/Jqtoc
    file_names.push("libraries/jquery.jqTOC.js");
    add_css("libraries/jquery.jqTOC.css");
    document.addEventListener('toontalk_initialized',
                              function () {
                                  $("div#table_of_contents").jqTOC({tocWidth:   200,
                                                                    tocTitle:   'Click to navigate',
                                                                    tocTopLink: 'Top of page'});
                              });
}

var published_page = get_boolean_option('published', false);

if (published_page) {
    file_names.push("support/published_support.js");
    // not using CDN first for CKEditor since customised it to include color buttons
    file_names.push("libraries/ckeditor/ckeditor.js");
}

// if (TOONTALK.CHROME_APP) {
//     file_names.push("libraries/translate_a/element.js?cb=googleTranslateElementInit");
// }

load_file(0, false); // TOONTALK.RUNNING_LOCALLY);

}());
