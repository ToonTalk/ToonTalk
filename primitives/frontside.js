 /**
 * Implements ToonTalk's frontside of a widget
 * Authors: Ken Kahn
 * License: New BSD
 */

/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */

window.TOONTALK.frontside =
(function (TT) {
    "use strict";
    // following needed due to containment mouse enter of a container from its contents isn't triggered since it has already happened
    var widgets_entered_stack = [];
    // While the mouse is over a widget these show what can be picked up (issue #400):
    // whatever is on a nest shrinks to half size so the nest shows around it (and can be picked up there),
    // a box with thin borders gets thicker ones that grow outwards (only the innermost box under the mouse -- see toontalk.css),
    // and very small widgets grow.
    // Also the birds of a nest glow while the mouse is over the nest (or its back) and the nests of a bird
    // while it is over the bird (issue #72).
    // Touch screens have no hover so these are only for a mouse or pen.
    var TINY_SIZE    = 16; // widgets narrower or shorter than this grow until they are at least GROWN_SIZE
    var GROWN_SIZE   = 24;
    var showing_nest_element, thickened_element, grown_element, widget_with_partners;
    var partner_elements = [];
    var frontside_element_of = function (element) {
        // the frontside of the widget that element is part of (if not part of a backside)
        while (element && !element.toontalk_widget_side) {
            element = element.parentElement;
        }
        if (element && $(element).is(".toontalk-frontside")) {
            return element;
        }
    };
    var nest_to_show = function (widget) {
        // if widget is a nest with something on it, or is what is on top of a nest, then returns the nest
        var nest = widget.is_nest() ? widget : widget.get_parent_of_frontside();
        var top_contents;
        if (!nest || !nest.is_nest || !nest.is_nest() || !nest.has_contents()) {
            return;
        }
        top_contents = nest.dereference();
        if (top_contents.is_backside() || (widget !== nest && widget !== top_contents.get_widget())) {
            return;
        }
        return nest;
    };
    var show_nest = function (nest_element) {
        // the class is on the nest so that whatever leaves the nest (e.g. taken by a robot) is no longer shrunk
        if (nest_element === showing_nest_element) {
            return;
        }
        $(showing_nest_element).removeClass("toontalk-nest-showing");
        showing_nest_element = nest_element;
        $(showing_nest_element).addClass("toontalk-nest-showing");
    };
    var thicken_box_borders = function (box_element) {
        if (box_element && !$(box_element).is(".toontalk-box-eighth-size-border, .toontalk-box-quarter-size-border")) {
            // borders are already thick enough (or not displayed since the box is too small)
            box_element = undefined;
        }
        if (box_element === thickened_element) {
            return;
        }
        $(thickened_element).removeClass("toontalk-box-with-thick-borders");
        thickened_element = box_element;
        $(thickened_element).addClass("toontalk-box-with-thick-borders");
    };
    var grow_if_tiny = function (element) {
        var rectangle, smaller;
        if (element === grown_element) {
            return;
        }
        if (grown_element) {
            grown_element.style.scale = "";
            grown_element = undefined;
        }
        if (!element) {
            return;
        }
        rectangle = element.getBoundingClientRect();
        smaller = Math.min(rectangle.width, rectangle.height);
        if (smaller > 0 && smaller < TINY_SIZE) {
            grown_element = element;
            grown_element.style.scale = Math.min(3, GROWN_SIZE/smaller);
        }
    };
    var address_of = function (widget) {
        // the same for a nest, its copies, and the birds that deliver to them
        if (widget.is_nest()) {
            return widget.get_guid();
        }
        return widget.get_nest_guid && widget.get_nest_guid();
    };
    var show_partners = function (widget) {
        var address, partner_class;
        if (widget && !widget.is_bird() && !widget.is_nest()) {
            widget = undefined;
        }
        if (widget === widget_with_partners) {
            return;
        }
        widget_with_partners = widget;
        partner_elements.forEach(function (element) {
            $(element).removeClass("toontalk-partner");
        });
        partner_elements = [];
        address = widget && address_of(widget);
        if (!address) {
            // also if the nest hasn't hatched yet
            return;
        }
        partner_class = widget.is_nest() ? ".toontalk-bird" : ".toontalk-nest";
        $(".toontalk-backside-of-top-level").find(partner_class).each(function () {
            var partner = this.toontalk_widget_side && this.toontalk_widget_side.get_widget();
            if (partner && partner !== widget && address_of(partner) === address) {
                $(this).addClass("toontalk-partner");
                partner_elements.push(this);
            }
        });
    };
    var widget_of_backside = function (element) {
        // if element is part of a backside (and not of a widget there) then returns the widget it is the back of
        var $side = $(element).closest(".toontalk-side");
        if ($side.is(".toontalk-backside")) {
            return $side.get(0).toontalk_widget_side && $side.get(0).toontalk_widget_side.get_widget();
        }
    };
    var update_hover_cues = function (target) {
        var element = frontside_element_of(target);
        var widget = element && element.toontalk_widget_side.get_widget();
        var nest;
        show_partners((widget && (nest_to_show(widget) || widget)) || (target && widget_of_backside(target)));
        if (!widget ||
            $(element).is(".toontalk-top-level-resource") ||
            $(element).closest(".toontalk-conditions-contents").length > 0) {
            // conditions on a robot's back can't be picked up
            show_nest();
            thicken_box_borders();
            grow_if_tiny();
            return;
        }
        nest = nest_to_show(widget);
        show_nest(nest && nest.get_frontside_element());
        thicken_box_borders($(element).closest(".toontalk-box").get(0));
        if (widget.is_hole() || nest) {
            grow_if_tiny();
        } else {
            grow_if_tiny(element);
        }
    };
    document.addEventListener('pointerover', function (event) {
        // nothing changes while a button is held down since the browser decides what is being dragged
        // by what is under the place where the button was pressed when the drag begins
        if (event.pointerType !== 'touch' && !event.buttons) {
            update_hover_cues(event.target);
        }
    }, true);
    document.addEventListener('pointerout', function (event) {
        if (event.pointerType !== 'touch' && !event.buttons && !event.relatedTarget) {
            // left the page
            update_hover_cues();
        }
    }, true);
    return {
        create: function (widget) {
            // where widget is a ToonTalk widget such as a number or a box
            var frontside = Object.create(this);
            var frontside_element = document.createElement('div');
            var $frontside_element = $(frontside_element);
            var click_handler = function (event) {
                var resource_element, to_run;
                if ($(event.target).is('.ui-resizable-handle')) {
                    // don't let resize events cause click response
                    // see http://stackoverflow.com/questions/5709220/how-to-cancel-click-after-resizable-events
                    return;
                }
                if (event.type === 'click' && event.which !== 1) {
                    // only left button opens it -- how could it be other than of 'click' type
                    return;
                }
                if (widget.get_open_backside_only_if_stopped() && widget.still_running()) {
                    return;
                }
                resource_element = $frontside_element.closest(".toontalk-top-level-resource").get(0);
                if (resource_element && !event.altKey) {
                    // can open top-level resources with Alt key
                    // clicking a part of one (e.g. a number in a box) runs that part or, if it has nothing to run, the whole thing (issue #66)
                    to_run = widget;
                    if (resource_element !== frontside_element && !(widget.can_run && widget.can_run())) {
                        to_run = resource_element.toontalk_widget_side.get_widget();
                    }
                    to_run.set_running(!to_run.still_running());
                } else {
                    if (TT.open_backside_only_if_alt_key && !event.altKey) {
                        // URL parameter used to restrict opening backside -- useful for puzzle construction
                        return;
                    }
                    widget.open_backside(undefined, event.togetherjsInternal && 0);
                    if (widget.robot_in_training()) {
                        widget.robot_in_training().backside_opened(widget);
                    }
                    widget.backup_all();
                }
                event.stopPropagation();
            };
            var mouse_enter_handler = function (event) {
                selection_feedback(widget, event);
                if (widgets_entered_stack.indexOf(widget) >= 0) {
                    // seems somehow can enter without exiting so this cleans things up in that case
                    widgets_entered_stack = [];
                } else {
                    widgets_entered_stack.push(widget);
                }
            };
            var selection_feedback = function (widget, event) {
                 // note that this highlights the backside if visible even if the widget passes the selection to its parent
                var backside = widget.get_backside();
                var wiggling_widget = (widget.is_empty_hole() ? widget.get_parent_of_frontside() : widget).get_selection();
                var frontside_element = wiggling_widget.get_frontside_element();
                var $selected = $(frontside_element);
                if (backside) {
                    TT.UTILITIES.highlight_element(backside.get_element());
                }
                // remove anything wiggling before adding something new
                $(".toontalk-wiggle").removeClass("toontalk-wiggle");
                if (!$selected.is(".toontalk-top-level-resource")) {
                    $selected.addClass("toontalk-wiggle");
                }
                event.stopPropagation();
            }
            var mouse_leave_handler = function (event) {
                var backside = widget.get_backside();
                var wiggling_widget = widget.is_empty_hole() ? widget.get_parent_of_frontside() : widget;
                if (backside) {
                    TT.UTILITIES.remove_highlight();
                }
                $(wiggling_widget.get_frontside_element()).removeClass("toontalk-wiggle");
                widgets_entered_stack.pop();
                if (widgets_entered_stack.length > 0) {
                    selection_feedback(widgets_entered_stack[widgets_entered_stack.length-1], event);
                }
            }
            var visible;
            $(frontside_element).addClass("toontalk-frontside toontalk-side");
            if (widget.get_infinite_stack()) {
                $(frontside_element).addClass("toontalk-infinite-stack");
            }
            frontside_element.toontalk_widget_side = widget;
            TT.UTILITIES.drag_and_drop(frontside_element);
            frontside.get_element = function () {
                return frontside_element;
            };
            frontside.get_widget = function () {
                return widget;
            };
            frontside.visible = function () {
                return visible;
            };
            frontside.set_visible = function (new_value, depth) {
                var widget = this.get_widget();
                // tried to return if no change if visibility but then loading backside of robot lost its conditions
                visible = new_value;
                if (new_value) {
                    TT.UTILITIES.when_attached(this.get_element(true),
                                               widget.render.bind(widget));
                }
                if (widget.walk_children_now_or_later) {
                    widget.walk_children_now_or_later(function (child_side, depth) {
                                                          child_side.set_visible(new_value, depth);
                                                          return true; // go on to next child
                                                      },
                                                      depth);
                }
            };
            // prefer addEventListener over JQuery's equivalent since when I inspect listeners I get a link to this code
            frontside_element.addEventListener('click',      click_handler);
            frontside_element.addEventListener('touchstart', click_handler);
            frontside_element.addEventListener("mouseenter", mouse_enter_handler);
            frontside_element.addEventListener("mouseleave", mouse_leave_handler);
            if (TT.debugging) {
                frontside_element.id = widget._debug_id;
            }
            return frontside;
        },

        update_display: function () {
            return this.get_widget().update_display();
        },

        remove: function () {
            // used to have debugging code that checked if was still attached
            // but when running unwatched might never have been attached
            var element = this.get_element();
            $(element).remove();
            // free the memory (tested and without the following memory footprint grows faster)
            element.toontalk_widget_side = null;
        },

        clear_selection_feedback_stack: function () {
            widgets_entered_stack = [];
        },

        clear_hover_cues: function () {
            // e.g. when something is picked up it should be dragged at its usual size
            update_hover_cues();
        }

    };
}(window.TOONTALK));
