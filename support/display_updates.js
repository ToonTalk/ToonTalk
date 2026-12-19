 /**
 * Implements ToonTalk's list of pending updates to the appearance of widgets
 * Authors: Ken Kahn
 * License: New BSD
 */

window.TOONTALK.DISPLAY_UPDATES =
(function (TT) {
    "use strict";
    // backsides, frontsides, and widgets (typically both sides) can be 'dirty'
    var pending_updates = [];
    // Widgets are redrawn just before the browser paints the screen (issue #562).
    // Redrawing stops after this many milliseconds and the rest wait for the next frame
    // so that many updates at once don't freeze the page and make animations jerky.
    var maximum_milliseconds_per_frame = 12;
    var updating = false;
    var update_scheduled = false;
    var next_frame = function (callback) {
        if (window.requestAnimationFrame) {
            window.requestAnimationFrame(callback);
        } else {
            TT.UTILITIES.set_timeout(callback);
        }
    };
    return {
        pending_update: function (x) {
            if (pending_updates.indexOf(x) >= 0) {
                // already scheduled to be rendered
                return;
            }
            pending_updates.push(x);
            this.update_display();
        },

        when_displayed: function (callback) {
            // calls the callback when there is nothing left to display
            if (document.hidden || (pending_updates.length === 0 && !updating)) {
                callback();
            } else {
                // not waiting for the next frame since there aren't any while the page is hidden
                setTimeout(this.when_displayed.bind(this, callback), 5);
            }
        },

        update_display: function () {
            if (update_scheduled || updating || document.hidden || pending_updates.length === 0) {
                // update already scheduled, being called while updating (the next frame is scheduled when done),
                // tab is hidden, or nothing queued
                return;
            }
            update_scheduled = true;
            // waiting for the next frame also gives others a chance to add to the queue (e.g. contents of box holes)
            next_frame(this.update_display_workhorse.bind(this));
        },

        update_display_workhorse: function () {
            var stop_time = Date.now()+maximum_milliseconds_per_frame;
            // updates queued while these are redrawn wait for the next frame
            var updates = pending_updates;
            var index = 0;
            pending_updates = [];
            update_scheduled = false;
            updating = true;
            try {
                while (index < updates.length && (index === 0 || Date.now() < stop_time)) {
                    try {
                        this.redraw(updates[index]);
                    } catch (error) {
                        if (TT.UTILITIES.is_stack_overflow(error)) {
                            // try again in the next frame
                            break;
                        }
                        TT.UTILITIES.report_internal_error(error);
                    }
                    index++;
                }
            } finally {
                if (index < updates.length) {
                    // out of time -- the rest go first in the next frame
                    pending_updates = updates.slice(index).concat(pending_updates.filter(function (update) {
                                                                                             return updates.indexOf(update, index) < 0;
                                                                                         }));
                }
                updating = false;
            }
            this.update_display();
        },

        redraw: function (pending_update) {
            var element = pending_update.get_element && pending_update.get_element();
            var $parent_side_element, backside;
            if (!element) {
                return;
            }
            if (!pending_update.visible() && !$(element).is(".toontalk-top-level-resource")) {
                // became invisible after being queued
                return;
            }
            if ($(element).is(".toontalk-not-observable")) {
                // will render again when this class is removed
                TT.DISPLAY_UPDATES.pending_update(pending_update);
                return;
            }
            if ($(element).is(".toontalk-has-attached-callback")) {
                if (element.parentElement && element.toontalk_attached_callback) {
                    // is already attached
                    element.toontalk_attached_callback();
                    element.toontalk_attached_callback = undefined;
                }
                // will be updated when attached
                return;
            }
            // if window was hidden and then shown elements might be stuck hidden
            // perhaps worth calling the following only when needed
            $(element).show();
            pending_update.update_display();
            // looks like fog if it is part of a robot's conditions and matches anything (issue #104)
            $(element).toggleClass("toontalk-matches-anything", !!pending_update.get_erased && pending_update.get_erased() === 'anything');
            if (pending_update.get_backside) {
                backside = pending_update.get_backside();
                if (backside && backside.visible()) {
                    backside.update_display();
                }
            }
            setTimeout(function () {
                           TT.UTILITIES.use_custom_tooltip(element);
                       });
            $parent_side_element = $(element).parent().closest(".toontalk-side");
            // ensure that it is resizable if appropriate
            if (element && !$(element).is(".toontalk-top-level-resource, .toontalk-bird, .toontalk-nest, .toontalk-box-hole, .toontalk-plain-text-element, .toontalk-conditions-contents, .toontalk-robot, .toontalk-widget, .toontalk-held-by-robot")) {
                // need to delay in order for the DOM to settle down with the changes caused by update_display
                TT.UTILITIES.set_timeout(function () {
                                             var border_size;
                                             if ($parent_side_element.is('.toontalk-box-hole') ||
                                                 $parent_side_element.is('.toontalk-nest')) {
                                                 // not resizable while in a box hole or on a nest
                                                 $(element).children(".ui-resizable-handle").hide();
                                             } else if (!$(element).is(".ui-resizable")) {
                                                 TT.UTILITIES.make_resizable($(element), pending_update);
                                                 if (pending_update.is_box()) {
                                                     border_size = pending_update.get_border_size();
                                                     $(element).children(".ui-resizable-handle").css({right:  -border_size,
                                                                                                      bottom: -border_size});
                                                 }
                                             } else {
                                                 $(element).children(".ui-resizable-handle").show();
                                             }
                                         });
            }
        }
    };
}(window.TOONTALK));
