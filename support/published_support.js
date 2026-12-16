 /**
 * Implements ToonTalk's JavaScript for published ToonTalk pages
 * (edits to published pages were saved back to Google Drive until that was removed -- issue #556)
 * Authors: Ken Kahn
 * License: New BSD
 */

/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */

window.TOONTALK.published_support = (function (TT) {

var ensure_toontalk_is_initialized = function () {
    // any web pages generated before the 8 January 2016 release need this to explicitly call initialize_toontalk
    if (window.TOONTALK.TOONTALK_URL) {
        // toontalk.js will call initialise when it is ready
        return;
    }
    // must be an older published page
    if (window.initialize_toontalk) {
        window.initialize_toontalk();
    } else {
        // check again in a second
        setTimeout(function () {
                       ensure_toontalk_is_initialized();
                   },
                   1000);
    }
};

ensure_toontalk_is_initialized();

return {
    create_editable_text: function () {
        return $('<div class="toontalk-edit" contenteditable="true">&nbsp;</div>').get(0);
    }};

}(window.TOONTALK));
