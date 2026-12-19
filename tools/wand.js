 /**
 * Implements ToonTalk's magic wand used for copying widgets
 * Authors: Ken Kahn
 * License: New BSD
 */

/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */

window.TOONTALK.wand = (function (TT) {
    "use strict";

    var wand = Object.create(null);

    var restore_erased = function (widget) {
        // erased numbers and the like still remember what they were when the robot was trained
        if (widget.get_erased && widget.get_erased()) {
            widget.set_erased(false);
        }
        if (widget.walk_children) {
            widget.walk_children(function (child_side) {
                if (child_side.get_widget) {
                    restore_erased(child_side.get_widget());
                }
                return true; // continue to next child
            });
        }
    };

    var copy_conditions = function (conditions, robot_backside_element) {
        // a copy of a robot's conditions is put on the work area with its usual size and with nothing erased
        // so there is something to try the robot on (issue #116)
        var copy = conditions.copy({});
        var work_area = conditions.top_level_widget().get_backside_element();
        var work_area_bounds = work_area.getBoundingClientRect();
        var robot_bounds = robot_backside_element.getBoundingClientRect();
        var gap = 20;
        var element, bounds, left, top;
        restore_erased(copy);
        element = conditions.add_to_top_level_backside(copy);
        bounds = element.getBoundingClientRect();
        // to the right of the robot's back, or else to the left of it, or else over it
        left = robot_bounds.right+gap;
        if (left+bounds.width+gap > work_area_bounds.right) {
            left = robot_bounds.left-bounds.width-gap;
            if (left < work_area_bounds.left) {
                left = work_area_bounds.right-bounds.width-2*gap;
            }
        }
        top = Math.max(work_area_bounds.top, Math.min(robot_bounds.top, work_area_bounds.bottom-bounds.height-gap));
        $(element).css({position: "absolute",
                        left: left-work_area_bounds.left,
                        top:  top-work_area_bounds.top,
                        "z-index": TT.UTILITIES.next_z_index()});
        return copy;
    };

    wand.create = function () {
        var held = false;
        var element;
        var wand =
            {apply_tool: function (widget, event) {
                            var widget_copy, $robot_backside;
                            if (!widget.is_top_level()) {
                                if (TT.sounds) {
                                    TT.sounds.magic.play();
                                }
                                $robot_backside = $(widget.get_element()).closest(".toontalk-conditions-panel, .toontalk-conditions-container")
                                                                         .closest(".toontalk-backside-of-robot");
                                if ($robot_backside.length > 0 && !widget.robot_in_training()) {
                                    widget_copy = copy_conditions(widget, $robot_backside.get(0));
                                } else {
                                    widget_copy = widget.add_copy_to_container();
                                }
                                widget_copy.update_display();
                                if (widget.robot_in_training()) {
                                    widget.robot_in_training().copied(widget, widget_copy, false);
                                }
                            }
                        },
            get_element: function () {
                            if (!element) {
                                element = document.createElement("div");
                                $(element).addClass("toontalk-wand");
                                TT.UTILITIES.give_tooltip(element, "I'm a magic wand. Drag me over the thing you want me to copy.");
                                TT.tool.add_listeners(element, this);
                                element.toontalk_tool = wand;
                            }
                            return element;
                        },
            held: function () {
                return held;
            },
            set_held: function(new_value) {
                var listen_for_command = function () {
                    TT.UTILITIES.listen_for_speech({commands: 'copy | abracadabra',
                                                    success_callback: function (command, event) {
                                                       var $highlighted_element, widget_side_under_tool, top_level_widget;
                                                       $highlighted_element = $(".toontalk-highlight");
                                                       if ($highlighted_element.length > 0) {
                                                           widget_side_under_tool = TT.UTILITIES.widget_side_of_jquery($highlighted_element);
                                                           if (widget_side_under_tool && widget_side_under_tool.top_level_widget) {
                                                               // need to determine the top_level_widget first since if tool is vacuum
                                                               // it will be removed
                                                               top_level_widget = widget_side_under_tool.top_level_widget();
                                                               this.apply_tool(widget_side_under_tool, event);
                                                               TT.tool.set_last_event_type(event.type);
                                                               top_level_widget.backup_all();
                                                               listen_for_command(); // listen for next command
                                                           }
                                                       }
                                                       return true;
                                                   }.bind(this)});
                }.bind(this);
                held = new_value;
                if (held) {
                    listen_for_command();
                } else {
                    TT.UTILITIES.stop_listening_for_speech();
                }
            }
        };
        return wand;
    };

    TT.creators_from_json["wand"] = function () {
        return TT.wand.create();
    };

    return wand;

}(window.TOONTALK));
