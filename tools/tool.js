 /**
 * Implements ToonTalk's code that is shared between all tools
 * Authors: Ken Kahn
 * License: New BSD
 */

/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */

window.TOONTALK.tool = (function (TT) {
    "use strict";

    // tools need to know mouse location if they are called via keyboard
    document.addEventListener('mousemove', function (event) {
        TT.tool.pageX = event.pageX;
        TT.tool.pageY = event.pageY;
    });

    var widget_side_under_tool, last_event_type;

    return {
        get_widget_side_under_tool: function () {
            // needed for vacuum to restore if speech command (is still held)
            return widget_side_under_tool;
        },
        set_last_event_type: function (new_value) {
            last_event_type = new_value;
        },
        add_listeners: function (element, tool) {
            var home_position, drag_x_offset, drag_y_offset, tool_height, highlighted_element, place_holder;

            var hold_place = function () {
                // a held tool is no longer part of the flow of the page (e.g. of the manual)
                // so keep its place so that what is below it doesn't move up (and then back down when the tool returns)
                if (place_holder || !element.parentElement || ['absolute', 'fixed'].indexOf($(element).css('position')) >= 0) {
                    return;
                }
                place_holder = document.createElement("div");
                $(place_holder).css({width:   $(element).outerWidth(),
                                     height:  $(element).outerHeight(),
                                     margin:  $(element).css('margin'),
                                     display: $(element).css('display'),
                                     float:   $(element).css('float')});
                element.parentElement.insertBefore(place_holder, element);
            };

            var give_up_place = function () {
                if (place_holder && !$(element).is(".toontalk-tool-held, .toontalk-tool-returning")) {
                    $(place_holder).remove();
                    place_holder = undefined;
                }
            };

            var moves_by_itself = 0; // used to ignore the end of earlier moves

            var when_move_finishes = function (handler) {
                var move = ++moves_by_itself;
                // moves take one second
                TT.UTILITIES.add_one_shot_event_handler(element, "transitionend", 1000,
                                                        function () {
                                                            if (move === moves_by_itself) {
                                                                handler();
                                                            }
                                                        });
            };

            var stop_moving_by_itself = function () {
                moves_by_itself++;
                $(element).removeClass("toontalk-tool-returning");
                if (tool.walk) {
                    tool.walk();
                }
            };

            var place_at = function (position) {
                var origin = TT.UTILITIES.absolute_position_origin(element);
                element.style.left = (position.left - origin.left) + "px";
                element.style.top  = (position.top  - origin.top)  + "px";
            };

            var walk_to = function (place) {
                var position = $(element).offset();
                if (typeof place.left !== 'number' || (Math.abs(place.left-position.left) < 30 && Math.abs(place.top-position.top) < 30)) {
                    return; // already there or don't know where the mouse is
                }
                hold_place();
                $(element).css({position: 'absolute'});
                place_at(position);
                TT.UTILITIES.set_timeout(function () {
                    $(element).css({position: ''});
                    $(element).addClass("toontalk-tool-returning");
                    tool.walk(place.left-position.left, place.top-position.top);
                    place_at(place);
                    when_move_finishes(stop_moving_by_itself);
                });
            };

            var pick_up = function (event) {
                var bounding_rect = element.getBoundingClientRect();
                var was_away_from_home = $(element).is(".toontalk-tool-held, .toontalk-tool-returning");
                last_event_type = undefined;
                if (was_away_from_home) {
                    // picked up while on its way home so stop where it is now
                    place_at({left: bounding_rect.left+window.pageXOffset,
                              top:  bounding_rect.top +window.pageYOffset});
                    $(element).addClass("toontalk-tool-held");
                }
                stop_moving_by_itself();
                if (tool.set_held) {
                    tool.set_held(true);
                }
                tool_height = bounding_rect.height;
                if (event) {
                    event.preventDefault();
                }
                // don't change CSS if just clicked upon (held for less than 200 milliseconds)
                setTimeout(function () {
                               // if tool doesn't support held() or is still held then change its CSS
                               if (!tool.held || tool.held()) {
                                   hold_place();
                                   $(element).addClass("toontalk-tool-held");
                               }
                           },
                           200);
                if (!was_away_from_home || !home_position) {
                    // otherwise picked up while on its way home
                    home_position = $(element).offset();
                }
                if (!event && tool.walk) {
                    // called by using the keyboard so comes to where the mouse is (issue #283)
                    walk_to({left: TT.tool.pageX,
                             top:  TT.tool.pageY});
                }
                document.addEventListener('mousemove', mouse_move);
                document.addEventListener('touchmove', mouse_move);
                document.addEventListener('mouseup',   mouse_up);
                document.addEventListener('touchend',  mouse_up);
                // rewrite using startsWith in ECMAScript version 6
                if (TT.logging && TT.logging.indexOf('touch') === 0) {
                    TT.debugging += "\nmouse_down at " + Date.now();
                }
                // might be picked up by control key or button so need the set offsets
                // but mouse down will reset them
                drag_x_offset = 0;
                drag_y_offset = 0;
                // not sure why the tool tip doesn't go away but force it here
                $(".ui-tooltip").each(function () {
                                          $(this).hide();
                                      });
            };

            var mouse_down = function (event) {
                // should this check which mouse button? (event.button)
                var bounding_rect = element.getBoundingClientRect();
                if (!tool.held || !tool.held()) {
                    pick_up(event);
                }
                drag_x_offset = TT.UTILITIES.get_mouse_or_first_touch_event_attribute('clientX', event) - bounding_rect.left;
                drag_y_offset = TT.UTILITIES.get_mouse_or_first_touch_event_attribute('clientY', event) - bounding_rect.top;
            };

            var input_area_under_tool = function (event) {
                // only some tools can be used on an input area on the back of something (issue #337)
                var element_on_page;
                if (!tool.find_input_area) {
                    return;
                }
                element_on_page = TT.UTILITIES.find_element_on_page(event, element, drag_x_offset, drag_y_offset-tool_height/2);
                return element_on_page && tool.find_input_area(element_on_page);
            };

            var mouse_move = function (event) {
                var input_area = input_area_under_tool(event);
                widget_side_under_tool = TT.UTILITIES.find_widget_side_on_page(event, element, drag_x_offset, drag_y_offset-tool_height/2);
                var new_highlighted_element, scroll_adjustment, origin;
                var point = {};
                event.preventDefault();
                if ($(element).is(".toontalk-tool-returning")) {
                    // was walking to where the mouse was
                    stop_moving_by_itself();
                }
                if (widget_side_under_tool && widget_side_under_tool.is_of_type("empty hole")) {
                    widget_side_under_tool = widget_side_under_tool.get_parent_of_frontside();
                }
                // not sure why the tool tip doesn't got away but force it here
                $(".ui-tooltip").each(function () {
                                          $(this).hide();
                                      });
                scroll_adjustment = scroll_if_needed(event);
                // using clientX and clientY so can pass event as point when appropriate
                point.clientX = TT.UTILITIES.get_mouse_or_first_touch_event_attribute('pageX', event) -scroll_adjustment.deltaX-drag_x_offset;
                point.clientY = TT.UTILITIES.get_mouse_or_first_touch_event_attribute('pageY', event) -scroll_adjustment.deltaY-drag_y_offset;
                // the tool is positioned relative to its container which isn't the page if Google Translate is on (issue 582)
                origin = TT.UTILITIES.absolute_position_origin(element);
                element.style.left = (point.clientX - origin.left) + "px";
                element.style.top  = (point.clientY - origin.top)  + "px";
                // rewrite using startsWith in ECMAScript version 6
                if (TT.logging && TT.logging.indexOf('touch') === 0) {
                    TT.debugging += "\nmouse_move at " + Date.now() + " now at " + element.style.left + ", " + element.style.top;
                }
                if (input_area) {
                    if (input_area !== highlighted_element) {
                        TT.UTILITIES.remove_highlight();
                        $(input_area).addClass("toontalk-highlight");
                        highlighted_element = input_area;
                    }
                    return;
                }
                if (widget_side_under_tool && widget_side_under_tool.get_widget().is_top_level()) {
                    if (highlighted_element) { // remove old highlighting
                        TT.UTILITIES.remove_highlight();
                        highlighted_element = undefined;
                    }
                    return;
                }
                if (widget_side_under_tool) {
                    new_highlighted_element = widget_side_under_tool.get_element();
                    if (new_highlighted_element === highlighted_element) {
                        return; // no change
                    }
                }
                if (!new_highlighted_element) {
                    TT.UTILITIES.remove_highlight();
                }
                highlighted_element = new_highlighted_element;
                TT.UTILITIES.highlight_element(highlighted_element);
            };

            var mouse_up = function (event) {
                var widget_side_under_tool = TT.UTILITIES.find_widget_side_on_page(event, element, drag_x_offset, drag_y_offset-tool_height/2);
                var input_area = input_area_under_tool(event);
                event.preventDefault();
                release_tool(element.toontalk_tool, widget_side_under_tool, event, input_area);
            }.bind(this);

            var scroll_if_needed = function (event) {
                var margin = 20;
                var deltaX = 0,
                    deltaY = 0;
                if (event.clientX < margin) {
                    deltaX = -margin;
                } else if (event.clientX+margin > window.innerWidth) {
                    deltaX = margin;
                }
                if (event.clientY < margin) {
                    deltaY = -margin;
                } else if (event.clientY+margin > window.innerHeight) {
                    deltaY = margin;
                }
                window.scrollBy(deltaX, deltaY);
                return {deltaX: deltaX,
                        deltaY: deltaY};
            };


            var go_home = function () {
                var position;
                if (tool.held && tool.held()) {
                    return; // picked up again
                }
                position = $(element).offset();
                $(element).removeClass("toontalk-tool-held");
                $(element).addClass("toontalk-tool-returning");
                if (tool.walk && home_position) {
                    tool.walk(home_position.left-position.left, home_position.top-position.top);
                }
                when_move_finishes(function () {
                                       stop_moving_by_itself();
                                       give_up_place();
                                   });
                // return animation depends upon this delay
                if (home_position) {
                    TT.UTILITIES.set_timeout(function () {
                                                 // using style.left and style.top to faciliate CSS animation
                                                 var origin = TT.UTILITIES.absolute_position_origin(element);
                                                 if (tool.held && tool.held()) {
                                                     return; // picked up again
                                                 }
                                                 element.style.left = (home_position.left - origin.left) + "px";
                                                 element.style.top  = (home_position.top  - origin.top)  + "px";
                                             });
                }
            };

            var release_tool = function (tool, widget_side_under_tool, event, input_area) {
                // defined so that this can be called by tool "sub-classes"
                var top_level_widget;
                if (input_area) {
                    // a menu is also a button and find_widget_side_on_page ignores buttons
                    widget_side_under_tool = TT.UTILITIES.widget_side_of_element($(input_area).closest(".toontalk-side").get(0));
                }
                if (widget_side_under_tool && widget_side_under_tool.is_of_type("empty hole")) {
                    widget_side_under_tool = widget_side_under_tool.get_parent_of_frontside();
                }
                if (highlighted_element) { // remove old highlighting
                    TT.UTILITIES.remove_highlight();
                }
                if (widget_side_under_tool && widget_side_under_tool.top_level_widget) {
                    if (last_event_type === undefined || last_event_type === event.type) {
                        // need to determine the top_level_widget first since if tool is vacuum
                        // it will be removed
                        top_level_widget = widget_side_under_tool.top_level_widget();
                        if (input_area) {
                            tool.copy_input_area(input_area);
                        } else {
                            tool.apply_tool(widget_side_under_tool, event);
                        }
                        last_event_type = event.type;
                        top_level_widget.backup_all();
                    }
                }
                if (!widget_side_under_tool && tool.nothing_under_tool) {
                    tool.nothing_under_tool();
                }
                if (tool.set_held) {
                    tool.set_held(false);
                }
                if (tool.time_until_finished && tool.time_until_finished() > 0) {
                    setTimeout(go_home, tool.time_until_finished());
                } else {
                    go_home();
                }
                document.removeEventListener('mousemove',    mouse_move);
                document.removeEventListener('touchmove',    mouse_move);
                document.removeEventListener('mouseup',      mouse_up);
                document.removeEventListener('touchend',     mouse_up);
                // rewrite using startsWith in ECMAScript version 6
                if (TT.logging && TT.logging.indexOf('touch') === 0) {
                    TT.debugging += "\nmouse_up at " + Date.now();
                    alert(TT.debugging);
                    TT.debugging = 'touch';
                }
            };

            element.addEventListener('mousedown',  mouse_down);
            element.addEventListener('touchstart', mouse_down);
            return pick_up;
       }
    };

}(window.TOONTALK));
