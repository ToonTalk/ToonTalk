 /**
 * Implements ToonTalk's interface to HTML elements
 * Authors: Ken Kahn
 * License: New BSD
 */

/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */
/*global $, BigInteger, bigrat */

(function () {

// this internal function is need by both element and element_backside
var is_transformation_option = function (attribute) {
    return (attribute === 'rotate' ||
            attribute === 'skewX' ||
            attribute === 'skewY' ||
            attribute === 'transform-origin-x' ||
            attribute === 'transform-origin-y');
};

// a picture's pen draws a line wherever robots move it while the pen is down (issue #411)
// these are not CSS so they are kept by the element rather than in its style
var pen_attributes = ['pen-down', 'pen-color', 'pen-width'];
var is_pen_attribute = function (attribute) {
    return pen_attributes.indexOf(attribute) >= 0;
};

var attribute_type = function (attribute) {
    if (['background-color', 'color', 'pen-color'].indexOf(attribute) >= 0) {
        return 'string';
    }
    // more to come
    return 'number';
};

var repaired_string_attribute = function (attribute, value) {
    // programs saved before issue #513 was fixed have a "0" added to the end of their colors
    // for each time they were saved, e.g. "rgb(255, 128, 0)0"
    if (typeof value !== 'string' || !(window.CSS && CSS.supports)) {
        return value;
    }
    while (!CSS.supports(attribute, value) && value[value.length-1] === '0' && value.length > 1) {
        value = value.substring(0, value.length-1);
    }
    return value;
};

var color_for_color_chooser = function (color) {
    // returns color as #rrggbb, the only kind of value a color input accepts
    var context = document.createElement('canvas').getContext('2d');
    context.fillStyle = '#000000';
    context.fillStyle = color; // ignored if color isn't a color
    if (context.fillStyle[0] === '#') {
        return context.fillStyle;
    }
    // rgba(...) since partly or fully transparent
    return '#ffffff';
};

var documentation_source = function (attribute) {
    if (is_pen_attribute(attribute)) {
        return window.TOONTALK.TOONTALK_URL + "docs/manual/elements.html#drawing";
    }
    if (attribute === 'transform-origin-x' || attribute === 'transform-origin-y') {
        // # added so rest is ignored
        return "https://developer.mozilla.org/en-US/docs/Web/CSS/transform-origin#" + attribute;
    } else if (is_transformation_option(attribute)) {
        return "https://developer.mozilla.org/en-US/docs/Web/CSS/transform#" + attribute;
    } else {
        return "http://www.w3.org/community/webed/wiki/CSS/Properties/" + attribute;
    }
};

window.TOONTALK.element = (function (TT) { // TT is for convenience and more legible code
    "use strict";

    var attributes_needing_updating = ["left", "top", "width", "height"];

    var element = Object.create(TT.widget);

    var value_in_pixels = function (value, attribute) {
        var last_character, number;
        if (!value) {
            return 0;
        }
        if (typeof value === 'number') {
            number = value;
        }
        if (value.length === 0) {
            number = 0;
        }
        if (typeof number === 'undefined') {
            last_character = value.substring(value.length-1);
            if ("0123456789x".indexOf(last_character) >= 0) {
                // assumes that the only CSS units ending in 'x' is 'px'
                number = parseFloat(value);
                if (isNaN(number)) {
                    return; // undefined
                }
            }
        }
        return canonicalise_value(number, attribute);
    };

    var canonicalise_value = function (value, attribute) {
        var new_value;
        if (["rotate", "skewX", "skewY"].indexOf(attribute) >= 0) {
            // ensure the value is between 0 and 360
            new_value = value % 360;
            if (new_value < 0) {
                new_value += 360;
            }
            return new_value;
        }
        return value;
    };

    var drawing_context = function (backside_element) {
        // a see-through canvas on a backside, under everything on it, where pens draw (issue #411)
        var canvas = $(backside_element).children("canvas.toontalk-drawing").get(0);
        var ratio  = window.devicePixelRatio || 1;
        var width  = backside_element.clientWidth;
        var height = backside_element.clientHeight;
        var context, old_drawing;
        if (!canvas) {
            canvas = document.createElement("canvas");
            canvas.className = "toontalk-drawing";
            // z-index -1 puts it above the backside's background and below everything else on it
            canvas.style.cssText = "position: absolute; left: 0; top: 0; z-index: -1; pointer-events: none;";
            backside_element.style.isolation = "isolate";
            backside_element.insertBefore(canvas, backside_element.firstChild);
        }
        if (canvas.width < width*ratio || canvas.height < height*ratio) {
            // grow it, keeping what has already been drawn
            if (canvas.width > 0 && canvas.height > 0) {
                old_drawing = document.createElement("canvas");
                old_drawing.width  = canvas.width;
                old_drawing.height = canvas.height;
                old_drawing.getContext("2d").drawImage(canvas, 0, 0);
            }
            canvas.width  = Math.max(canvas.width,  Math.ceil(width*ratio));
            canvas.height = Math.max(canvas.height, Math.ceil(height*ratio));
            canvas.style.width  = canvas.width/ratio  + "px";
            canvas.style.height = canvas.height/ratio + "px";
            if (old_drawing) {
                canvas.getContext("2d").drawImage(old_drawing, 0, 0);
            }
        }
        // only the part over the backside shows
        canvas.style.clip = "rect(0px, " + width + "px, " + height + "px, 0px)";
        context = canvas.getContext("2d");
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        return context;
    };

    var wrap_location = function (widget, css) {
        var parent_of_frontside, left, top, changed, container_width, container_height, widget_width, widget_height;
        if (css.left || css.top) {
            // elements (like turtles) by default wrap -- TODO: make this configurable
            if (widget.being_dragged) {
                return;
            }
            parent_of_frontside = widget.get_parent_of_frontside();
            // a scaled element is as big as its width and height attributes, not its unscaled element
            // (a large picture dropped with its top a little above its work area wrapped to the bottom -- issue #480)
            widget_width  = (widget.get_width  && widget.get_width())  || $(widget.get_element()).width();
            widget_height = (widget.get_height && widget.get_height()) || $(widget.get_element()).height();
            if (parent_of_frontside) {
                if (css.left) {
                    container_width = parent_of_frontside.is_element() ?
                                      parent_of_frontside.get_original_width() :
                                      parent_of_frontside.get_width();
                    if (css.left < widget_width/-2 ||
                        css.left > container_width+widget_width/2) {
                        // if center is off the left or the right edge
                        // if negative after mod add width -- do another mod in case was positive
                        // keep it within the bounds of its container
                        // note that if the container has scaling transforms those are ignored here
                        if (container_width > 0) {
                            left = ((css.left%container_width)+container_width)%container_width;
                        } else {
                            left = css.left;
                        }
                        if (css.left !== left) {
                            css.left = left;
                            changed = true;
                        }
                    }
                }
                if (css.top) {
                    container_height = parent_of_frontside.is_element() ?
                                       parent_of_frontside.get_original_height() :
                                       parent_of_frontside.get_height();
                    if (css.top < widget_height/-2 ||
                        css.top > container_height+widget_height/2) {
                        // if center is above top or below bottom
                        if (container_height > 0) {
                            top = ((css.top%container_height)+container_height)%container_height;
                        } else {
                            top = css.top;
                        }
                        if (css.top !== top) {
                            css.top = top;
                            changed = true;
                        }
                    }
                }
                return changed;
            }
        }
    };

    element.create = function (original_html, style_attributes, description, children, sound_effect_or_sound_effect_file_name, video_object_or_video_file_name, ignore_pointer_events, additional_classes) {
        var new_element = Object.create(element);
        var guid = TT.UTILITIES.generate_unique_id(); // needed for copying tables
        var widget_drag_started = new_element.drag_started;
        var attribute_widgets_in_backside_table = {}; // table relating attribute_name and widget in backside table
        var original_copies                     = {}; // table relating attribute_name and all the widget copies for that attribute
        var sound_effect, video_object;
        var source_URL;
        var html, text, initialized, original_width, original_height, current_width, current_height, font_size,
            pending_css, transform_css, on_update_display_handlers, widget_set_running, widget_can_run, pen;
        if (!style_attributes) {
            style_attributes = ['left', 'top', 'width', 'height'];
        }
        new_element.is_element = function () {
            return true;
        };
        new_element.is_resizable = function () {
            return true;
        };
        new_element.get_HTML = function () {
            return html;
        };
        new_element.get_guid = function () {
            return guid;
        };
        new_element.get_text = function () {
            var frontside_element, html;
            if (text === undefined) {
                frontside_element = this.get_frontside_element();
                if (frontside_element) {
                    text = frontside_element.textContent;
                } else {
                    // create temporary element with HTML to obtain its text
                    html = this.get_HTML();
                    frontside_element = html && html[0] == '<' && $(html).get(0);
                    if (frontside_element) {
                        document.body.appendChild(frontside_element);
                        text = frontside_element.textContent;
                        $(frontside_element).remove();
                    } else {
                        // plain text element
                        text = html;
                    }
                }
                if (text === "" && frontside_element && frontside_element.nodeName !== "IMG") {
                    // TODO: IMG test should be generalised
                    // might have just been created by dragging from elsewhere
                    this.update_display();
                    text = frontside_element.textContent;
                }
                if (text === "") {
                    // e.g. is an image
                    return this.get_HTML();
                }
            }
            return text;
        };
        new_element.set_HTML = function (new_value) {
            var frontside_element = this.get_frontside_element();
            var old_html, $resize_handles;
            var transform_HTML = function (html) {
                // maybe more to come but now adds target='_blank' to anchors
                // TOOD: determine if there are situations where this isn't wanted and the current page should be replaced
                var anchor_start = 0;
                var target_blank = "target='_blank'"; // TODO: make constant after ECMA version 5
                var anchor_end, target_blank_start;
                // the HTML may have been made by someone else so remove anything that could run JavaScript (issue #523)
                html = TT.UTILITIES.safe_html(html);
                while (true) {
                    anchor_start = html.indexOf("<a ", anchor_start);
                    if (anchor_start < 0) {
                        break;
                    }
                    anchor_end = html.indexOf('>', anchor_start);
                    if (anchor_end < 0) {
                        break;
                    }
                    anchor_start += 3;
                    target_blank_start = html.indexOf(target_blank, anchor_start);
                    if (target_blank_start < 0 || target_blank_start > anchor_end) {
                        html = html.substring(0, anchor_start) + target_blank + html.substring(anchor_start);
                    }
                }
                if (html.indexOf("data:image") === 0) {
                    html = "<image src='" + html + "'>";
                } else if (html.indexOf("data:audio") === 0) {
                    html = "<audio src='" + html + "'>";
                } else if (html.indexOf("data:video") === 0) {
                    html = "<video src='" + html + "'>";
                }
                if (html === "") {
                    // need to have something to see - thin space fills that role
                    html = "&thinsp;";
                }
                // TODO: support data: text, uuencoded text, and HTML
                return html;
            }.bind(this);
            if (html === new_value) {
                return false;
            }
            this.initialize_element();
            old_html = html;
            html = transform_HTML(new_value);
            text = undefined; // needs to be recomputed
            if (!frontside_element) {
                return false;
            }
            // remove children so will be updated but keep the handles for resizing it (issue #277)
            $resize_handles = $(frontside_element).children(".ui-resizable-handle").detach();
            $(frontside_element).children().remove();
            if (this.is_plain_text_element()) {
                // the following is necessary so that when placed in boxes
                // and is scaled to fit it doesn't change its line breaks
                // note that don't want to set the html instance variable
                frontside_element.innerHTML = html;
            } else {
                frontside_element.innerHTML = html; // until re-rendered
            }
            $(frontside_element).append($resize_handles);
            if (initialized) {
                // need to know new dimensions to scale appropriately
                this.compute_original_dimensions(true);
            }
            // e.g. a scale comparing this with another text (issue #274)
            (this.get_listeners('value_changed') || []).forEach(function (listener) {
                listener({type: 'value_changed',
                          old_value: old_html,
                          new_value: html});
            });
            if (initialized) {
                // user sensors, as numbers do (issue #147)
                TT.UTILITIES.dispatch_toontalk_event(this, 'value changed', {old_value: old_html,
                                                                             new_value: html});
            }
            return true;
        };
        // sub classes can call set_HTML_from_sub_classes from within their set_HTML without recurring
        // since this closes over value calling super by storing and invoking this.set_HTML doesn't work
        // if as in attribute_object.set_HTML it needs to set_HTML of its copies (without each of them doing the same)
        new_element.set_HTML_from_sub_classes = new_element.set_HTML;
        new_element.set_text = function (new_value) {
            var frontside_element = this.get_frontside_element();
            var set_first_text_node = function (element) {
                var contents = $(element).contents();
                if (contents.length === 0) {
                    frontside_element.textContent = new_value;
                    return;
                }
                contents.each(function () {
                    if (this.nodeType == Node.TEXT_NODE) {
                        this.textContent = new_value;
                        new_value = ""; // empty the other ones
                    } else {
                        set_first_text_node(this, new_value);
                    }
                });
            }
            if (!frontside_element) {
                return false;
            }
            if (new_value === frontside_element.textContent) {
                return false;
            }
            if ($(frontside_element).is(".toontalk-plain-text-element")) {
                return this.set_HTML(new_value);
            }
            set_first_text_node(frontside_element);
            return this.set_HTML(frontside_element.innerHTML);
        };
        new_element.get_style_attributes = function () {
            return style_attributes;
        };
        new_element.set_style_attributes = function (new_value) {
            style_attributes = new_value;
        };
        new_element.get_attribute_widgets_in_backside_table = function () {
            return attribute_widgets_in_backside_table;
        };
        new_element.set_attribute_widgets_in_backside_table = function (new_value) {
            attribute_widgets_in_backside_table = new_value;
        };
        new_element.get_original_copies = function () {
            return original_copies;
        };
        new_element.get_pending_css = function () {
            return pending_css;
        };
        new_element.get_pen = function () {
            // undefined until a pen attribute is set (issue #411)
            // a copy so saving (which marks the objects it visits) leaves the pen alone
            return pen && {down:  pen.down,
                           color: pen.color,
                           width: pen.width};
        };
        new_element.set_pen = function (new_pen) {
            pen = new_pen && {down:  new_pen.down,
                              color: new_pen.color,
                              width: new_pen.width};
        };
        new_element.get_transform_css = function () {
            return transform_css;
        };
        new_element.add_to_css = function (attribute, value) {
            if (is_transformation_option(attribute)) {
                // could remove attribute if value is 0
                if (!transform_css) {
                    transform_css = {};
                }
                transform_css[attribute] = value;
                return;
            }
            if (attribute === 'font-size') {
                // plain text in a box or on a nest has a font that fits so need to remember this
                font_size = value;
            }
            if (!pending_css) {
                pending_css = {};
            }
            pending_css[attribute] = value;
        };
        var transform_to_CSS = function () {
            return ['rotate', 'skewX', 'skewY'].map(function (name) {
                return transform_css && typeof transform_css[name] === 'number' ? name + '(' + transform_css[name] + 'deg)' : '';
            }).join('');
        };
        var dimensions_from_nest_or_pan = function (parent) {
            var dimensions;
            if (parent && (parent.is_nest() || (parent.is_hole() && parent.is_scale_pan && parent.is_scale_pan()))) {
                dimensions = parent.get_contents_dimensions();
                if (dimensions && dimensions.width && dimensions.height) {
                    return dimensions;
                }
            }
        };
        new_element.apply_css = function () {
            var transform = "";
            var parent, frontside_element, current_pending_css, new_dimensions, dimensions_from_parent, in_conditions, container_dimensions, position_css;
            frontside_element = this.get_frontside_element();
            if (!frontside_element) {
                return;
            }
            // what a robot expects is shown without being rotated or skewed
            // since otherwise it sticks out of the small area for showing it (issue #322)
            in_conditions = $(frontside_element).closest(".toontalk-conditions-contents").length > 0;
            if ($(frontside_element).is(".toontalk-not-observable")) {
                // trying to figure out its original dimensions
                return;
            }
            if (!jQuery.contains(window.document, frontside_element)) {
                // not yet attached so postpone
                TT.UTILITIES.when_attached(frontside_element, this.apply_css.bind(this));
                return;
            }
            if (this.is_plain_text_element()) {
                if (!pending_css) {
                    pending_css = {};
                }
                parent = this.get_parent();
                dimensions_from_parent = parent && (parent.is_nest() || parent.is_hole() || parent.is_robot());
                if (dimensions_from_parent) {
                    new_dimensions = this.get_parent().get_contents_dimensions();
                    current_width  = new_dimensions.width;
                    current_height = new_dimensions.height;
                    this.plain_text_dimensions(current_width, current_height);
                } else if (current_width) {
                    new_dimensions = {width:  current_width,
                                      height: current_height};
                } else {
                    new_dimensions = {width:  TT.UTILITIES.get_element_width(frontside_element),
                                      height: TT.UTILITIES.get_element_height(frontside_element)};
                }
                if (new_dimensions.width && dimensions_from_parent) {
                    // font size based on width doesn't adjust for FONT_ASPECT_RATIO since WWWWWWWWWWWW is too wide
                    // for single line plain text (forced by substitution of &NBSP; used (current_width  || this.get_width())/this.get_text().length)
                    pending_css['font-size'] = TT.UTILITIES.font_size(this.get_text(),
                                                                      new_dimensions.width,
                                                                      {height: new_dimensions.height});
                    pending_css.width     = new_dimensions.width;
                    pending_css.height    = new_dimensions.height;
                    pending_css.transform = '';
                    $(frontside_element).css(pending_css);
                    pending_css = undefined;
                    return;
                }
                if (!pending_css.width && !pending_css.height) {
                    // not constrained by parent and size not explicitly set so remove any font-size set while so constrained
                    // but use the font-size attribute if it was set
                    pending_css["font-size"] = font_size || '';
                    pending_css["width"]     = '';
                    pending_css["height"]    = '';
                } else {
                    pending_css['font-size'] = TT.UTILITIES.font_size(this.get_text(),
                                                                      (pending_css.width || new_dimensions.width),
                                                                      {height: pending_css.height || new_dimensions.height});
                }
                if (!transform_css) {
                    $(frontside_element).css(pending_css);
                    return;
                }
                // continue processing (e.g. for transformations)
            }
            container_dimensions = !this.is_plain_text_element() && dimensions_from_nest_or_pan(this.get_parent());
            if (container_dimensions && original_width && original_height) {
                // fit it on the nest or in the pan of the scale (issue #268)
                if (!pending_css) {
                    pending_css = {};
                }
                // where it is depends upon what it is on
                delete pending_css.left;
                delete pending_css.top;
                position_css = {left: frontside_element.style.left,
                                top:  frontside_element.style.top};
                pending_css.position = 'absolute';
                TT.UTILITIES.scale_element(frontside_element,
                                           container_dimensions.width,
                                           container_dimensions.height,
                                           original_width,
                                           original_height,
                                           !in_conditions && transform_to_CSS(),
                                           pending_css);
                $(frontside_element).css(position_css);
                pending_css = undefined;
                return;
            }
            if (!pending_css && !transform_css) {
                return;
            }
            if (pending_css) {
                if (pending_css.width) {
                    current_width  = pending_css.width;
                }
                if (pending_css.height) {
                    current_height = pending_css.height;
                }
            } else {
                pending_css = {};
            }
            // otherwise rotations become more like revolutions
            // though this problem only occurs if left or top attributes have also been used in the element widget
            pending_css.position = 'absolute';
            if (transform_css && in_conditions) {
                // may have been transformed before being added to the robot's conditions
                pending_css.transform = '';
            } else if (transform_css) {
                transform = transform_to_CSS();
                if (typeof transform_css['transform-origin-x']  === 'number'|| typeof transform_css['transform-origin-y'] === 'number') {
                    pending_css['transform-origin'] = (transform_css['transform-origin-x'] || 0) + ' ' + (transform_css['transform-origin-y'] || 0);
                }
            };
            if ($(frontside_element).is(".toontalk-conditions-contents") && this.is_image_element()) {
                // if an image is in a condition then make it as tall as the condition area
                // and no wider than the condition area
                $(frontside_element).children("img").css({"max-width": "100%",
                                                          height:      "100%"});
                $(frontside_element).css({transform: ''}); // remove any transforms
                pending_css = undefined;
                return;
            }
            if (current_width || current_height) {
                wrap_location(this, pending_css);
                if (transform) {
                    TT.UTILITIES.add_transform_to_css(transform, "", pending_css, frontside_element.parentElement.className.indexOf("toontalk-box-hole") < 0);
                }
                if (!this.constrained_by_container() && this.is_plain_text_element()) {
                    $(frontside_element).css(pending_css);
                    return;
                }
                $(frontside_element).css({width: '', height: ''});
                current_pending_css = pending_css;
                TT.UTILITIES.run_when_dimensions_known(frontside_element,
                                                       function (original_parent) {
                                                           var parent = this.get_parent_of_frontside();
                                                           wrap_location(this, current_pending_css);
                                                           if ($(frontside_element).is(".toontalk-conditions-contents") && this.directly_inside_conditions_container()) {
                                                               // TODO: determine if $(frontside_element).is(".toontalk-conditions-contents") is redundant
                                                               // use container dimensions if inside a condition container
                                                               current_width  = TT.UTILITIES.get_toontalk_css_numeric_attribute("width",  ".toontalk-conditions-container");
                                                               current_height = TT.UTILITIES.get_toontalk_css_numeric_attribute("height", ".toontalk-conditions-container");
                                                           }
                                                           if (this.ok_to_set_dimensions() || this.constrained_by_container()) {
                                                               TT.UTILITIES.scale_element(frontside_element,
                                                                                          current_width,
                                                                                          current_height,
                                                                                          original_width,
                                                                                          original_height,
                                                                                          transform,
                                                                                          current_pending_css,
                                                                                          original_parent,
                                                                                          // no need to translate if no parent
                                                                                          !parent);
                                                           }
                                                           pending_css = undefined;
                                                       }.bind(this));
                return;
            } else {
                // use center for transform-origin unless in a box hole
                wrap_location(this, pending_css);
                TT.UTILITIES.add_transform_to_css(transform, "", pending_css, frontside_element.parentElement.className.indexOf("toontalk-box-hole") < 0);
                $(frontside_element).css(pending_css);
            }
            pending_css = undefined;
        };
        new_element.on_update_display = function (handler) {
            if (!on_update_display_handlers) {
                on_update_display_handlers = [handler];
            } else {
                on_update_display_handlers.push(handler);
            }
        };
        new_element.fire_on_update_display_handlers = function () {
            if (on_update_display_handlers) {
                TT.UTILITIES.set_timeout(function () {
                        on_update_display_handlers.forEach(function (handler, index) {
                            if (!handler()) {
                                // transient handler
                                on_update_display_handlers.splice(index, 1);
                            };
                        });
                    });
            }
        };
        new_element.is_image_element = function () {
            return $(this.get_frontside_element()).children("img").length > 0;
        };
        new_element.get_additional_classes = function () {
            return additional_classes;
        };
        new_element.set_additional_classes = function (new_value) {
            additional_classes = new_value;
        };
        new_element.get_children = function () {
            return children;
        };
        new_element.get_child = function (index) {
            if (children) {
                return children[index];
            }
        };
        new_element.set_sound_effect = function (new_value) {
            sound_effect = new_value;
            sound_effect.volume = TT.UTILITIES.get_audio_volume(sound_effect);
        };
        new_element.get_sound_effect = function () {
            return sound_effect;
        };
        new_element.get_video_object = function () {
            var frontside_element;
            if (!video_object) {
                frontside_element = this.get_frontside_element();
                if (frontside_element) {
                    video_object = frontside_element.getElementsByTagName('video')[0];
                }
            }
            return video_object;
        };
        new_element.set_video_object = function (new_value) {
            video_object = new_value;
        };
        new_element.get_ignore_pointer_events = function () {
            return ignore_pointer_events;
        };
        new_element.set_ignore_pointer_events = function (new_value) {
            ignore_pointer_events = new_value;
             $(this.get_frontside_element()).find(":not(ui-resizable-handle)")
                                            .css({"pointer-events": new_value ? "none" : "auto"});
        };
        new_element.get_source_URL = function () {
            return source_URL;
        };
        new_element.set_source_URL = function (new_value, no_refresh) {
            var old_value = source_URL;
            if (old_value === new_value) {
                return;
            }
            source_URL = new_value;
            if (!no_refresh) {
                this.refresh();
            }
            return true;
        };
        new_element.use_scaling_transform = function (css) {
            if (css.width === '') {
                css.width = undefined;
            }
            if (css.height === '') {
                css.height = undefined;
            }
            // instead of updating the CSS width and height this uses the scaling transform instead
            if (original_width === undefined) {
                // without its HTML its dimensions will never be known and it would never be displayed
                // e.g. when a page is loaded with a picture on a nest or scale (issue #268)
                this.initialize_element(true);
                TT.UTILITIES.run_when_dimensions_known(this.get_frontside_element(),
                                                       function () {
                                                           TT.UTILITIES.scale_element(this.get_frontside_element(), css.width, css.height, original_width, original_height, undefined, css);
                                                       }.bind(this));
            } else {
                TT.UTILITIES.scale_element(this.get_frontside_element(), css.width, css.height, original_width, original_height, undefined, css);
            }
        };
        new_element.add_standard_widget_functionality(new_element);
        widget_set_running = new_element.set_running.bind(new_element);
        new_element.set_running = function (new_value, top_level_context) {
            widget_set_running(new_value, top_level_context);
            // and also any attribute value widgets
            Object.keys(attribute_widgets_in_backside_table).forEach(function (attribute_name) {
                attribute_widgets_in_backside_table[attribute_name].set_running(new_value, top_level_context);
            });
            if (!new_value && this.visible()) {
                // if stopped ensure that the latest attribute values are used to render this
                style_attributes.forEach(function (attribute_name) {
                                             this.add_to_css(attribute_name, this.get_attribute(attribute_name));
                                         }.bind(this));
                this.render_if_visible();
            }
            children.forEach(function (child) {
                child.set_running(new_value, top_level_context);
            });
        };
        new_element.add_parts_that_may_run = function (parts) {
            TT.widget.add_parts_that_may_run.call(this, parts);
            Object.keys(attribute_widgets_in_backside_table).forEach(function (attribute_name) {
                parts.push(attribute_widgets_in_backside_table[attribute_name]);
            });
            children.forEach(function (child) {
                parts.push(child.get_widget());
            });
        };
        widget_can_run = new_element.can_run.bind(new_element);
        new_element.can_run = function (options) {
            // options.widgets_considered is to avoid infinite recursion
            // it the list of widgets already tested if they can run_when_dimensions_known
            var widgets_considered = options && options.widgets_considered;
            var result;
            if (typeof widgets_considered === 'undefined') {
                widgets_considered = [];
            }
            if (widgets_considered.indexOf(this) >= 0) {
                return false;
            }
            widgets_considered.push(this);
            if (widget_can_run(options)) {
                return true;
            }
            Object.keys(attribute_widgets_in_backside_table).some(function (attribute_name) {
                if (attribute_widgets_in_backside_table[attribute_name].can_run(options)) {
                    result = true;
                    return true;
                }
            }.bind(this));
            if (result) {
                return result;
            }
            children.some(function (child) {
                if (child.can_run(options)) {
                    result = true;
                    return true;
                }
            });
            return result;
        }
        new_element.drag_started = function (json, is_resource) {
            this.drag_x_offset = json.view.drag_x_offset;
            this.drag_y_offset = json.view.drag_y_offset;
            widget_drag_started.call(this, json, is_resource);
        };
        new_element.update_display = function () {
            var frontside_element = this.get_frontside_element(true);
            var backside = this.get_backside();
            var element_description = function (element) {
                if (this.is_image_element()) {
                    return "image";
                }
                if ($(element).is(".toontalk-plain-text-element")) {
                    return "text";
                }
                return "element";
            }.bind(this);
            if (this.being_dragged) {
                return;
            }
            if ($(element).is(".toontalk-has-attached-callback")) {
               // will be updated when attached
               // note that this check is also made in display_updates.js but update_display can be called directly
               return;
            }
            if (this.get_erased()) {
                var width, height;
                if ($(frontside_element).parent(".toontalk-backside").is("*")) {
                    width  = "";
                    height = "";
                } else {
                    width  = "100%";
                    height = "100%";
                }
                this.save_dimensions();
                $(frontside_element).removeClass() // remove them all
                                    .empty()
                                    .addClass("toontalk-erased-element toontalk-side")
                                    .css({width:     width,
                                          height:    height,
                                          position:  '',    // no longer absolute (maybe shouldn't have been since is presumably a condition)
                                          transform: ''}); // remove any transformations
                if (this.get_erased() === 'anything') {
                    TT.UTILITIES.give_tooltip(frontside_element, this.get_title_of_erased_widget());
                } else if (this.inside_conditions_container()) {
                    TT.UTILITIES.give_tooltip(frontside_element, "This is an element that has been erased. It will match any element." +
                                                                 (this.next_erased() === 'anything' ? " Erase it again and it will match with anything." : ""));
                } else {
                    TT.UTILITIES.give_tooltip(frontside_element, "This is an erased element. It will replace its HTML with the HTML of the element you drop on it.");
                }
                return;
            }
            if ($(frontside_element).is(".toontalk-erased-element")) {
                // was erased but no longer
                $(frontside_element).removeClass("toontalk-erased-element");
                this.restore_dimensions();
            }
            if (!initialized) {
                this.initialize_element();
            }
            if (this.is_plain_text_element()) {
                if (!this.constrained_by_container()) {
                    this.plain_text_dimensions();
                } else {
                    $(frontside_element).css({width:  '',
                                              height: ''});
                }
            }
            if (typeof original_width === 'undefined' && frontside_element.parentElement) {
                // if it doesn't have a parentElement it is too early
                if (this.is_plain_text_element()) {
                    this.plain_text_dimensions();
                } else {
                    this.compute_original_dimensions();
                }
            }
            this.apply_css();
            if (children) {
                children.forEach(function (child) {
                    try {
                        frontside_element.appendChild(child.get_frontside_element(true));
                    } catch (ignore_error) {
                        // Sentry caught an error here:
                        // Node cannot be inserted at the specified point in the hierarchy
                    }
                    child.set_visible(true);
                    child.update_display();
                });
            } else {
                children = [];
            }
            this.fire_on_update_display_handlers();
            if (!TT.open_backside_only_if_alt_key) {
                TT.UTILITIES.give_tooltip(frontside_element,
                                          "Click to see the backside where you can place robots or change the style of this " +
                                          element_description(frontside_element) + ".");
            }
            // will enable/disable as appropriate
            this.set_ignore_pointer_events(this.get_ignore_pointer_events());
        };
        new_element.initialize_element = function (only_if_not_initialized) {
            var frontside_element = this.get_frontside_element();
            var additional_classes, $resize_handles;
            if (only_if_not_initialized && initialized) {
                // resetting the HTML would remove its parts (issue #349)
                return;
            }
            if (frontside_element) {
                html = this.get_HTML();
                // keep the handles for resizing it (issue #277)
                $resize_handles = $(frontside_element).children(".ui-resizable-handle").detach();
                frontside_element.innerHTML = html;
                $(frontside_element).append($resize_handles);
                $(frontside_element).addClass("toontalk-element-frontside");
                if (this.is_plain_text_element()) {
                    //  give it a class that will give it a better font and size
                    additional_classes = this.get_additional_classes();
                    if (additional_classes) {
                        $(frontside_element).addClass(additional_classes);
                    }
                    $(frontside_element).addClass("ui-widget toontalk-plain-text-element");
                } else if (this.is_image_element()) {
                    $(frontside_element).addClass("toontalk-image-element");
                } else {
                    $(frontside_element).addClass("toontalk-non-plain-text-element");
                }
                initialized = true;
            }
        };
        new_element.is_plain_text_element = function () {
            var html = this.get_HTML();
            var element_start;
            // is not plain text if it contains <x ... where x is a character
            if (!html) {
                return;
            }
            return !html.match(/<\w/);
        };
        new_element.plain_text_dimensions = function (width, height) {
            // this is to scale the element (and its font) properly
            // TODO: fix this in a principled manner
            if (this.constrained_by_container()) {
                return;
            }
            var frontside_element = this.get_frontside_element();
            original_width  = width  || 12*this.get_text().length;
            original_height = height || 32;
            this.saved_width  = original_width;
            this.saved_height = original_height;
//             this.add_to_css('width', original_width);
//             this.add_to_css('height', original_height);
        };
        new_element.compute_original_dimensions = function (recompute) {
            TT.UTILITIES.original_dimensions(this,
                                             function (width, height) {
                                                 var parent = this.get_parent_of_frontside();
                                                 original_width  = width;
                                                 original_height = height;
                                                 if (parent) {
                                                     if (parent.get_box) {
                                                         parent.get_box().render_if_visible();
                                                         return;
                                                     } // else if there is another container that constrains the dimensions of this rerender it too
                                                 }
                                                 // reapply CSS attribute values
                                                 style_attributes.forEach(function (attribute_name) {
                                                                              // should this be conditional on attribute name not being 'left' or 'top'?
                                                                              this.add_to_css(attribute_name, this.get_attribute(attribute_name));
                                                                          }.bind(this));
                                                 this.render_if_visible();
                                             }.bind(this),
                                             recompute);
        };
        new_element.get_attribute_from_current_css = function (attribute) {
            var frontside_element, value;
            if (attribute === 'width' && (current_width || original_width)) {
                return current_width || original_width;
            }
            if (attribute === 'height' && (current_height || original_height)) {
                return current_height || original_height;
            }
            if (attribute === 'font-size' && font_size && this.is_plain_text_element()) {
                // not the size that fits in the box or nest it is in
                return font_size;
            }
            frontside_element = this.get_frontside_element(true);
            value = TT.UTILITIES.get_style_numeric_property(frontside_element, attribute);
//             value = frontside_element.style[attribute];
            if (value === "") {
                // this caused integer rounding (at least of font-size)
                // but if the above doesn't find a value seems sometimes this does
                value = $(frontside_element).css(attribute);
            }
            if (!value) {
                // zero is the default value -- e.g. for transformations such as rotate
                return 0;
            }
            if (typeof value === 'number') {
                if (attribute === 'left' || attribute === 'top') {
                    // if scaled (about its center) its left and top have the offset of the scaling added (issue #480)
                    return value-TT.UTILITIES.scaling_offset_in_position(frontside_element, attribute);
                }
                return value;
            }
            if (value.charAt(value.length-1) === "%") {
                if (attribute === 'left' || attribute === 'top') {
                    return $(frontside_element).offset()[attribute];
                }
                // any need for something like the following?
                // return parseFloat(value.substring(0, value.length-2))*attribute-of-parent;
            }
            return value;
        };
        new_element.get_original_width = function () {
            return original_width;
        };
        new_element.get_original_height = function () {
            return original_height;
        };
        new_element.increment_width = function (delta) {
//          console.log("delta: " + delta + " new width: " + ((current_width  || original_width) + delta));
            this.set_attribute('width',  (current_width  || original_width)  + delta);
        };
        new_element.increment_height = function (delta) {
            this.set_attribute('height', (current_height || original_height) + delta);
        };
        new_element.get_width = function () {
            return current_width;
        };
        new_element.get_height  = function () {
            return current_height;
        };
        new_element.add_child = function (widget) {
            var $widget_element = $(widget.get_frontside_element(true));
            var $this_element   = $(this.get_frontside_element(true));
            var new_relative_position;
            children.push(widget);
            widget.set_parent_of_frontside(this);
            new_relative_position = TT.UTILITIES.set_position_relative_to_element($widget_element, $this_element, $widget_element.offset(), true);
            if (widget.is_element()) {
                widget.set_location_attributes(new_relative_position.left, new_relative_position.top);
            }
            // signal event in case a sensor is listening
            TT.UTILITIES.dispatch_widget_added($this_element.get(0), {element_widget: $widget_element.get(0),
                                                                      where: 'front'});
            if (this.robot_in_training()) {
                this.robot_in_training().dropped_on(widget, this);
            }
        };
        new_element.removed_from_container = function (child_side, event) {
            var index = children.indexOf(child_side);
            if (index >= 0) {
                children.splice(index, 1);
                // signal event in case a sensor is listening (issue #349)
                TT.UTILITIES.dispatch_widget_removed(this.get_frontside_element(true), {element_widget: child_side.get_frontside_element(true),
                                                                                       where: 'front'});
            }
        };
        new_element.set_HTML(original_html.toString());
        new_element.set_description(description);
        if (sound_effect_or_sound_effect_file_name) {
            // by supporting both the sound effect and the file name we can get sharing of audio objects between copies of the same element
            if (typeof sound_effect_or_sound_effect_file_name === 'string') {
                if (sound_effect_or_sound_effect_file_name.indexOf("http") < 0 &&
                    sound_effect_or_sound_effect_file_name.indexOf("data:") < 0) {
                    // if it is a relative path then treat it relative to the ToonTalk web site
                    sound_effect_or_sound_effect_file_name = TT.TOONTALK_URL + sound_effect_or_sound_effect_file_name;
                }
                new_element.set_sound_effect(new Audio(sound_effect_or_sound_effect_file_name));
            } else {
                new_element.set_sound_effect(sound_effect_or_sound_effect_file_name);
            }
        }
        if (video_object_or_video_file_name) {
            // by supporting both the video object and the file name we can get sharing of video objects between copies of the same element
            if (typeof video_object_or_video_file_name === 'string') {
                // removed  + "' alt='" + video_object_or_video_file_name since might be long data string
                original_html = "<video src='" + video_object_or_video_file_name + "'/>";
                new_element.set_HTML(original_html);
            } else {
                new_element.set_video_object(video_object_or_video_file_name);
            }
        }
        if (TT.debugging) {
            new_element._debug_id = TT.UTILITIES.generate_unique_id();
            new_element._debug_string = new_element.to_debug_string();
        }
        if (children) {
            children.forEach(function (child) {
                child.set_parent_of_frontside(new_element);
            });
        } else {
            children = [];
        }
        return new_element;
    };

    element.copy = function (parameters) {
        // copy has a copy of the attributes array as well
        var style_attributes = this.get_style_attributes();
        var copy = element.create(this.get_HTML(),
                                  style_attributes.slice(),
                                  this.get_description(),
                                  TT.UTILITIES.copy_widgets(this.get_children()),
                                  this.get_sound_effect(),
                                  this.get_video_object(),
                                  this.get_ignore_pointer_events());
        var attribute_widgets_in_backside_table = this.get_attribute_widgets_in_backside_table();
        var attribute_widgets_in_backside_table_copy = {};
        var backside = copy.get_backside(this.visible());
        // a sound from a URL is already loaded by its Audio object so no need to fetch it again (issue #351)
        copy.set_source_URL(this.get_source_URL(), !!this.get_sound_effect());
        copy.set_pen(this.get_pen());
        if (parameters) {
            if (!parameters.elements_copied) {
                parameters.elements_copied = {};
            }
            parameters.elements_copied[this.get_guid()] = copy;
        }
        Object.keys(attribute_widgets_in_backside_table).forEach(
                        function (attribute_name) {
                            attribute_widgets_in_backside_table_copy[attribute_name] = attribute_widgets_in_backside_table[attribute_name].copy(parameters);
                            attribute_widgets_in_backside_table_copy[attribute_name].set_parent_of_frontside(backside, false, true); // a white lie
                            copy.set_attribute(attribute_name, this.get_attribute(attribute_name));
                        }.bind(this));
        copy.set_attribute_widgets_in_backside_table(attribute_widgets_in_backside_table_copy);
        return this.add_to_copy(copy, parameters);
    };

    element.match = function (other) {
        if (this.get_erased && this.get_erased()) {
            if (other.match_with_any_element) {
                return other.match_with_any_element();
            }
            this.last_match = other;
            return this;
        }
        if (!other.match_with_another_element_widget) {
            this.last_match = other;
            return this;
        }
        return other.match_with_another_element_widget(this);
    };

    element.match_with_any_element = function () {
        return 'matched';
    };

    element.match_with_another_element_widget = function (element_pattern) {
        // TODO: match children elements as well
        var text_pattern;
        if (this.get_HTML() === element_pattern.get_HTML()) {
            return 'matched';
        }
        text_pattern = element_pattern.get_text();
        if (text_pattern !== "" && text_pattern === this.get_text()) {
            return 'matched';
        }
        element_pattern.last_match = this;
        return element_pattern;
    };

    element.compare_with = function (other) {
        if (other.compare_with_other_element) {
            return other.compare_with_other_element(this);
        }
    };

    element.compare_with_other_element = function (other_element) {
        var comparison = other_element.get_HTML().localeCompare(this.get_HTML());
        if (comparison < 0) {
            return -1;
        }
        if (comparison > 0) {
            return 1;
        }
        return comparison;
    };

    element.get_path_to = function (widget, robot) {
        var children = this.get_children();
        var index = children.indexOf(widget);
        var path, sub_path;
        if (index >= 0) {
            return element.path.create(index);
        }
        children.forEach(function (child, child_index) {
            if (child.get_path_to) {
                sub_path = child.get_path_to(widget, robot);
                if (sub_path) {
                    path = element.path.create(child_index);
                    path.next = sub_path;
                }
            }
        });
        return path;
    };

    TT.creators_from_json["element_path"] = function (json, additional_info) {
        var path = element.path.create(json.index);
        if (json.next) {
            path.next = TT.UTILITIES.create_from_json(json.next, additional_info);
        }
        return path;
    };

    element.dereference_path = function (path, robot) {
        var index, child, children;
        if (path) {
            index = path.get_index && path.get_index();
            if (!TT.debugging || typeof index === 'number') {
                children = this.get_children();
                child = children[index]
                if (child) {
                    if (child.dereference_contents && !path.not_to_be_dereferenced) {
                        // this will dereference the top of a nest instead of the nest itself
                        return child.dereference_contents(path.next || path, robot);
                    }
                    if (path.next) {
                        if (child.dereference_path) {
                            return child.dereference_path(path.next, robot);
                        } else {
                            TT.UTILITIES.report_internal_error("Expected to refer to a child of " + child + " but it lacks a method to obtain " + TT.path.toString(path.next));
                        }
                    }
                    if (path.removing_widget) {
                        if (!child.get_infinite_stack()) {
                            robot.remove_from_container(child, this, path.not_to_be_dereferenced);
                        }
                    }
                    return child;
                }
            }
            TT.UTILITIES.display_message(this + " unable to dereference the path: " + TT.path.toString(path), {only_if_new: true});
        } else {
            return this;
        }
    };

    element.path = {
        create: function (index) {
            return {
                get_index: function () {
                    return index;
                },
                toString: function () {
                    return "the " + TT.UTILITIES.ordinal(index) + " widget ";
                },
                get_json: function (json_history, callback, start_time, depth) {
                    callback({type: "element_path",
                              index: index,
                              next: this.next && this.next.get_json(json_history)},
                             start_time,
                             depth+1);
                }
            };
        }
    };

    element.widget_side_dropped_on_me = function (side_of_other, options) {
        // TODO: involve Bammer the Mouse if being watched
        // TODO: use erased widgets for type coercion
        if (side_of_other.is_backside()) {
            return false;
        }
//         if (!side_of_other.is_element() && !side_of_other.is_number()) {
//             // numbers can become more "element" like when on another element -- e.g. the score
//             // TODO: render numbers on top of elements differently
//             return false;
//         }
        if (this.get_erased() && side_of_other.get_HTML) {
            this.set_HTML(side_of_other.get_HTML());
            this.set_erased(false);
            side_of_other.remove();
        } else {
            this.add_child(side_of_other);
            this.render_if_visible();
        }
        return true;
    };

    element.create_backside = function () {
        return TT.element_backside.create(this);
    };

    element.get_attribute_from_pending_css = function (attribute) {
        var pending_css = this.get_pending_css();
        var transform_css;
        if (pending_css && pending_css[attribute]) {
            return pending_css[attribute];
        }
        transform_css = this.get_transform_css();
        if (transform_css && transform_css[attribute]) {
            return transform_css[attribute];
        }
    };

    element.get_attribute = function (attribute) {
        var value, adjustment, frontside_element;
        if (is_pen_attribute(attribute)) {
            return this.get_pen_attribute(attribute);
        }
        value = this.get_attribute_from_pending_css(attribute);
        if (attribute_type(attribute) === 'string') {
            // a color is a string -- adding the position adjustment below turned "red" into "red0" (issue #513)
            if (typeof value === 'undefined') {
                frontside_element = this.get_frontside_element();
                value = (frontside_element && $(frontside_element).css(attribute)) || "";
            }
            return value;
        }
        if (attribute === 'left') {
            frontside_element = this.get_frontside_element();
            adjustment = TT.UTILITIES.translate_x(frontside_element);
        } else if (attribute === 'top') {
            frontside_element = this.get_frontside_element();
            adjustment = TT.UTILITIES.translate_y(frontside_element);
        } else {
            adjustment = 0;
        }
        if (typeof value !== 'undefined' && value != 'auto') {
            return value+adjustment;
        };
        return this.get_attribute_from_current_css(attribute)+adjustment;
    };

    element.set_attribute = function (attribute, new_value, handle_training, add_to_style_attributes) {
        var frontside = this.get_frontside(true);
        var frontside_element = frontside.get_element();
        var css = {};
        var update_attribute_widgets = function (new_value) {
            var attribute_widgets = this.get_original_copies()[attribute];
            if (attribute_widgets) {
                // first one is the master copy
                // calling set_value causes infinite recursion
                attribute_widgets.forEach(function (attribute_widget) {
                    attribute_widget.set_value_from_sub_classes(bigrat.fromDecimal(new_value));
                });
            }
        }.bind(this);
        var current_value, new_value_number;
        var adjustment, style_attributes, pen_was_at;
        if (is_pen_attribute(attribute)) {
            return this.set_pen_attribute(attribute, new_value, handle_training, add_to_style_attributes);
        }
        if (!frontside_element) {
            return false;
        }
        if (attribute_type(attribute) === 'string') {
            return this.set_string_attribute(attribute, new_value, handle_training, add_to_style_attributes);
        }
        if (attribute === 'left') {
            adjustment = TT.UTILITIES.translate_x(frontside_element);
        } else if (attribute === 'top') {
            adjustment = TT.UTILITIES.translate_y(frontside_element);
        } else {
            adjustment = 0;
        }
        current_value = this.get_attribute_from_pending_css(attribute);
        new_value -= adjustment;
        if (current_value === new_value) {
            return false;
        }
        if (typeof current_value === 'undefined') {
            current_value = this.get_attribute_from_current_css(attribute);
            if (current_value === new_value) {
                return false;
            }
        }
        // need to use a number for JQuery's css otherwise treats "100" as "auto"
        new_value_number = value_in_pixels(new_value, attribute);
        if (typeof new_value_number === 'number') {
            if (current_value == new_value_number) {
                // using == instead of === since want type coercion. current_value might be a string
                return false;
            }
            // seems we have to live with integer values for width and height
//             if ((attribute === 'width' || attribute === 'height') &&
//                 current_value == Math.round(new_value_number)) { // note double equal here
//                 // width and height as CSS style attributes become integers so don't set if equal when rounded
//                 return;
//             }
            if (TT.logging && TT.logging.indexOf('attribute:') >= 0 && TT.logging.indexOf(attribute) >= 0) {
                console.log("Attribute " + attribute + " set to " + new_value_number + " was " + current_value + " at " + Date.now() + " for " + this);
            }
            new_value = new_value_number;
            if (attribute === 'left' || attribute === 'top') {
                update_attribute_widgets(new_value);
            }
        }
        if (handle_training && this.robot_in_training()) {
            this.robot_in_training().edited(this, {setter_name: "set_attribute",
                                                   argument_1: attribute,
                                                   argument_2: new_value,
                                                   toString: "change the '" + attribute + "' style to " + new_value + " of",
                                                   button_selector: ".toontalk-element-" + attribute + "-attribute-input"});
        }
        if (!(this.constrained_by_container())) {
            if ((attribute === 'left' || attribute === 'top') && this.pen_is_down() && !this.pen_lifted) {
                pen_was_at = this.pen_location();
            }
            this.add_to_css(attribute, new_value);
            if (pen_was_at) {
                this.queue_pen_line(pen_was_at, this.pen_location(), attribute);
            }
            if (add_to_style_attributes) {
                style_attributes = this.get_style_attributes();
                if (style_attributes.indexOf(attribute) < 0) {
                    style_attributes.push(attribute);
                }
            }
            this.render_if_visible();
        }
        return true;
    };

    element.get_pen_attribute = function (attribute) {
        var pen = this.get_pen();
        switch (attribute) {
            case 'pen-down':
            return pen ? pen.down : 0;
            case 'pen-color':
            return pen ? pen.color : "black";
            case 'pen-width':
            return pen ? pen.width : 2;
        }
    };

    element.set_pen_attribute = function (attribute, new_value, handle_training, add_to_style_attributes) {
        // pen-down is 1 for down and 0 for up, pen-color is a color such as red, and pen-width is in pixels (issue #411)
        var pen = this.get_pen() || {down: 0, color: "black", width: 2};
        var style_attributes;
        if (attribute === 'pen-color') {
            new_value = String(new_value).trim();
            if (window.CSS && CSS.supports && !CSS.supports('color', new_value)) {
                // not a color (e.g. misspelled) so ignore it
                return false;
            }
        } else {
            new_value = typeof new_value === 'number' ? new_value : parseFloat(new_value);
            if (isNaN(new_value)) {
                return false;
            }
            if (attribute === 'pen-width') {
                new_value = Math.max(0, new_value);
            }
        }
        if (new_value === this.get_pen_attribute(attribute)) {
            return false;
        }
        if (handle_training && this.robot_in_training()) {
            this.robot_in_training().edited(this, {setter_name: "set_attribute",
                                                   argument_1: attribute,
                                                   argument_2: new_value,
                                                   toString: "change the '" + attribute + "' to " + new_value + " of",
                                                   button_selector: ".toontalk-element-" + attribute + "-attribute-input"});
        }
        pen[attribute.substring(4)] = new_value; // down, color, or width
        this.set_pen(pen);
        if (add_to_style_attributes) {
            style_attributes = this.get_style_attributes();
            if (style_attributes.indexOf(attribute) < 0) {
                style_attributes.push(attribute);
            }
        }
        // show the new value in its attribute widgets
        (this.get_original_copies()[attribute] || []).forEach(function (attribute_widget) {
            if (attribute === 'pen-color') {
                attribute_widget.set_HTML_from_sub_classes(new_value);
            } else {
                attribute_widget.set_value_from_sub_classes(bigrat.fromDecimal(new_value));
            }
        });
        return true;
    };

    element.pen_is_down = function () {
        var pen = this.get_pen();
        return pen && pen.down > 0 && pen.width > 0;
    };

    element.pen_location = function () {
        // where the center of this element is according to its left and top attributes
        // and where it is shown, which differs once it has gone past an edge and come back on the other side
        var number = function (attribute) {
            return parseFloat(this.get_attribute(attribute));
        }.bind(this);
        var left = number('left'), top = number('top'), width = number('width'), height = number('height');
        var shown = {left: left, top: top};
        if ([left, top, width, height].some(isNaN)) {
            return;
        }
        wrap_location(this, shown);
        return {x:       left       + width/2,
                y:       top        + height/2,
                shown_x: shown.left + width/2,
                shown_y: shown.top  + height/2};
    };

    element.queue_pen_line = function (from, to, attribute) {
        // lines are drawn soon after rather than immediately
        // so that a robot changing left and then top makes one line rather than two
        var lines, last;
        if (!from || !to) {
            return;
        }
        if (!this.pen_lines_to_draw) {
            this.pen_lines_to_draw = [];
        }
        lines = this.pen_lines_to_draw;
        last = lines[lines.length-1];
        if (last && last.changed && last.changed !== attribute && last.to.x === from.x && last.to.y === from.y) {
            // e.g. left then top: one move
            last.to = to;
            last.changed = undefined;
        } else {
            lines.push({from: from,
                        to: to,
                        changed: attribute,
                        color: this.get_pen_attribute('pen-color'),
                        width: this.get_pen_attribute('pen-width')});
        }
        if (!this.pen_drawing_scheduled) {
            this.pen_drawing_scheduled = true;
            setTimeout(function () {
                this.pen_drawing_scheduled = false;
                this.draw_pen_lines();
            }.bind(this));
        }
    };

    element.draw_pen_lines = function () {
        var lines = this.pen_lines_to_draw;
        var parent = this.get_parent_of_frontside();
        var context;
        this.pen_lines_to_draw = [];
        if (!lines || lines.length === 0 || !parent || !parent.is_backside() || !parent.get_element()) {
            // only draws on a backside such as a work area
            return;
        }
        context = drawing_context(parent.get_element());
        context.lineCap  = "round";
        context.lineJoin = "round";
        lines.forEach(function (line) {
            if (Math.abs((line.to.x-line.from.x)-(line.to.shown_x-line.from.shown_x)) > 0.5 ||
                Math.abs((line.to.y-line.from.y)-(line.to.shown_y-line.from.shown_y)) > 0.5) {
                // went past an edge and came back on the other side so no line across the middle
                return;
            }
            context.strokeStyle = line.color;
            context.lineWidth   = line.width;
            context.beginPath();
            context.moveTo(line.from.shown_x, line.from.shown_y);
            context.lineTo(line.to.shown_x,   line.to.shown_y);
            context.stroke();
        });
    };

    element.set_string_attribute = function (attribute, new_value, handle_training, add_to_style_attributes) {
        // colors are strings so they mustn't have a position adjustment subtracted
        // or be turned into a number of pixels (which made every new color 0: issue #513)
        var style_attributes;
        new_value = String(new_value).trim();
        if (new_value === this.get_attribute(attribute)) {
            return false;
        }
        if (window.CSS && CSS.supports && !CSS.supports(attribute, new_value)) {
            // not a color (e.g. misspelled) so ignore it
            return false;
        }
        if (handle_training && this.robot_in_training()) {
            this.robot_in_training().edited(this, {setter_name: "set_attribute",
                                                   argument_1: attribute,
                                                   argument_2: new_value,
                                                   toString: "change the '" + attribute + "' style to " + new_value + " of",
                                                   button_selector: ".toontalk-element-" + attribute + "-attribute-input"});
        }
        if (!(this.constrained_by_container())) {
            this.add_to_css(attribute, new_value);
            if (add_to_style_attributes) {
                style_attributes = this.get_style_attributes();
                if (style_attributes.indexOf(attribute) < 0) {
                    style_attributes.push(attribute);
                }
            }
            this.render_if_visible();
            // and show the new value in its attribute widgets
            (this.get_original_copies()[attribute] || []).forEach(function (attribute_widget) {
                attribute_widget.set_HTML_from_sub_classes(new_value);
            });
        }
        return true;
    };

    element.dropped_on_style_attribute = function (dropped, attribute_name, options) {
        var widget_string, widget_number, attribute_name, attribute_value, attribute_numerical_value, new_value;
        if (!dropped) {
            return;
        }
        widget_string = dropped.toString();
        if (dropped.is_number()) {
            attribute_value = this.get_attribute(attribute_name);
            if (typeof attribute_value === 'number') {
                attribute_numerical_value = attribute_value;
            } else if (attribute_value === 'auto') {
                switch (attribute_name) {
                    case "left":
                    attribute_numerical_value = $(this.get_frontside_element()).offset().left;
                    break;
                    case "top":
                    attribute_numerical_value = $(this.get_frontside_element()).offset().top;
                    break;
                    default:
                    attribute_numerical_value = 0;
                }
            } else {
                attribute_numerical_value = parseFloat(attribute_value);
                // what if NaN?
            }
            widget_number = dropped.to_float();
            switch (widget_string.substring(0, 1)) {
                case '-':
                new_value = attribute_numerical_value - widget_number;
                break;
                case '*':
                new_value = attribute_numerical_value * widget_number;
                break;
                case '/':
                new_value = attribute_numerical_value / widget_number;
                break;
                case '^':
                new_value = Math.pow(attribute_numerical_value, widget_number);
                break;
                default:
                new_value = attribute_numerical_value + widget_number;
            }
            // following doesn't handle training since is handled below
            this.set_attribute(attribute_name, new_value, false);
            if (options.event || (options.robot && options.robot.visible())) {
                this.get_backside().render();
            }
        }
        if (!dropped.get_infinite_stack()) {
            dropped.remove();
        }
        if (options.event && this.robot_in_training()) {
            this.robot_in_training().dropped_on(dropped, this.create_attribute_widget(attribute_name));
        }
    };

    element.get_attribute_widget_in_backside_table = function (attribute_name, dont_create, additional_info) {
        var attribute_widget = this.get_attribute_widgets_in_backside_table()[attribute_name];
        if (!attribute_widget && !dont_create) {
            attribute_widget = this.create_attribute_widget(attribute_name, additional_info);
            this.get_attribute_widgets_in_backside_table()[attribute_name] = attribute_widget;
        }
        return attribute_widget;
    };

    element.create_attribute_widget = function (attribute_name, additional_info) {
        var selector = ".toontalk-element-" + attribute_name + "-attribute-input";
        var backside_element = this.get_backside_element();
        var attribute_value = this.get_attribute(attribute_name);
        var this_element_widget = this;
        var add_attribute_widget_functionality = function (attribute_name, attribute_widget) {
            var widget_to_string               = attribute_widget.toString;
            var widget_equals                  = attribute_widget.equals;
            var widget_get_custom_title_prefix = attribute_widget.get_custom_title_prefix;
            var remove_widget = attribute_widget.remove;
            // following needs to be in an outer scope for drag_listener
            widget_update_display = attribute_widget.update_display;
            attribute_widget.element_widget = this;
            attribute_widget.attribute = attribute_name; // TODO: rename? use accessors?
            attribute_widget.get_type_name = function (plural) {
                if (plural) {
                    return "element attributes";
                }
                return "element attribute";
            };
            attribute_widget.toString = function () {
                return widget_to_string.call(this) + " (" + this.attribute + " of " + this.get_attribute_owner() + ")";
            };
            attribute_widget.get_default_description = function () {
                return (attribute_type(this.attribute) === 'string' ? "the " : "a number that is the ") +
                       this.attribute + " of " + this.get_attribute_owner().toString({plain_text: true}) + ".";
            };
            attribute_widget.get_custom_title_prefix = function () {
                return "I'm the '" + this.attribute + "' attribute of " + this.get_attribute_owner().toString({inside_tool_tip: true}) + " \n" +
                       (attribute_type(this.attribute) === 'string' ?
                        // a color (issue #513)
                        "Drop text such as red or #ff8000 on me or edit my backside to change the color. " :
                        "Drop a number on me or edit my backside to change my value. ") +
                       "My backside has an info button to learn more.";
            };
            attribute_widget.equals = function (other) {
                if (attribute_name === other.attribute) {
                    return this.equals(other.element_widget);
                }
                return widget_equals.call(this, other);
            };
            attribute_widget.update_display = function () {
                var attribute_value, owner, decimal_value, css;
                if (!this.get_erased()) {
                    owner = this.get_attribute_owner();
                    if (owner.get_parent_of_frontside() &&
                        owner.get_parent_of_frontside().is_element() &&
                        !owner.being_dragged &&
                        !owner.constrained_by_container()) {
                        // owner is part of an element so use its value to determine the CSS of this child
                        css = {};
                        decimal_value = bigrat.toDecimal(this.get_value());
                        css[this.attribute] = decimal_value;
                        if (wrap_location(owner, css)) {
                            this.set_value(css[this.attribute]);
                        }
                        $(owner.get_frontside_element()).css(css);
                    } else {
                        // if owner is "free" (not a child of another element widget) then it should be updated with the current value
                        attribute_value = owner.get_attribute(this.attribute);
                        if (!isNaN(attribute_value)) {
                            value_setter(attribute_value);
                        }
                    }
                }
                widget_update_display.call(this);
            };
            widget_copier = attribute_widget.copy.bind(attribute_widget);
            attribute_widget.copy = function (parameters) {
                var copy_of_this_element_widget;
                if (parameters)  {
                    if (parameters.just_value) {
                        // just copy as a number
                        return widget_copier(parameters);
                    }
                    if (parameters.elements_copied) {
                        copy_of_this_element_widget = parameters.elements_copied[this_element_widget.get_guid()];
                    }
                }
                return this.add_to_copy((copy_of_this_element_widget || this_element_widget).create_attribute_widget(attribute_name), parameters);
            };
            attribute_widget.get_json = function (json_history, callback, start_time, depth) {
                var new_callback = function (json, start_time, depth) {
                    callback({type: 'attribute_widget',
                              attribute_name: attribute_name,
                              element: json},
                             start_time,
                             depth+1);
                };
                TT.UTILITIES.get_json(this_element_widget, json_history, new_callback, start_time, depth+1);
            };
            attribute_widget.get_original_attribute_widget = function () {
                var copies = this_element_widget.get_original_copies()[attribute_name];
                return copies && copies[0];
            };
            attribute_widget.is_attribute_widget_copy = function (attribute_widget) {
                var copies = this_element_widget.get_original_copies()[attribute_name];
                return copies && copies.indexOf(attribute_widget) >= 0;
            };
            attribute_widget.get_attribute_owner = function () {
                // return this_element_widget or backside top ancestor of type element
                var get_backside_parent = function (widget) {
                    // follows front side parent until a backside parent is found
                    var parent = widget.get_parent_of_frontside();
                    if (parent) {
                        if (parent.is_backside()) {
                            return parent;
                        }
                        if (parent.is_nest()) {
                            // nests "insulates attribute widgets from changing "aligence" to what they are on the back of
                            return;
                        }
                        return get_backside_parent(parent.get_widget());
                    }
                    // if backside never opened then the attribute_widget may not have a parent
                    // which is OK since will treat this_element_widget as its owner
                };
                // if this is a copy use the original
                var original, backside_ancestor_side, widget, widget_parent;
                backside_ancestor_side = get_backside_parent(this);
                if (!backside_ancestor_side) {
                    original = this.get_original_attribute_widget();
                    if (original && original !== this) {
                        return original.get_attribute_owner();
                     }
                     return this_element_widget;
                }
                if (!backside_ancestor_side.get_widget().is_element()) {
                    return this_element_widget;
                }
                widget = backside_ancestor_side.get_widget();
                widget_parent = widget.get_parent_of_backside();
                while ((widget_parent &&
                        widget_parent.get_widget().is_element())) {
                    widget = widget_parent.get_widget();
                    widget_parent = widget.get_parent_of_backside();
                }
                return widget;
            };
            attribute_widget.remove = function (event, do_not_remove_children) {
                // when removing an attribute widget also remove it from the table of original copies
                var original_copies = this_element_widget.get_original_copies()[attribute_name];
                var index = original_copies && original_copies.indexOf(this);
                if (index >= 0) {
                    original_copies.splice(index, 1);
                }
                remove_widget.call(this, event, do_not_remove_children);
            };
            attribute_widget.get_help_URL = function () {
                return documentation_source(attribute_name);
            };
        }.bind(this);
        var create_numeric_attribute_widget = function (attribute_name, attribute_value) {
            var attribute_widget = TT.number.create(0, 1);
            add_attribute_widget_functionality(attribute_name, attribute_widget);
            attribute_widget.set_value_from_decimal(attribute_value);
            attribute_widget.set_format('decimal');
            // another way to implement this would be for the recursive call to add an extra parameter: ignore_copies
            attribute_widget.set_value = function (new_value) {
                try {
                    // need to convert new_value into a decimal approximation
                    // since bigrat.toDecimal works by converting the numerator and denominator to JavaScript numbers
                    // so best to approximate -- also should be faster to do arithmetic
                    var copies = this_element_widget.get_original_copies()[attribute_name];
                    var decimal_value = typeof new_value === 'number' ? new_value : bigrat.toDecimal(new_value);
                    var value_approximation = bigrat.fromDecimal(decimal_value);
                    // tried decimal_value.toPrecision(5) but a robot might be adding 1/1000000 each time and it be lost then
                    if (this.get_attribute_owner().set_attribute(this.attribute, decimal_value)) {
                        // if the new_value is different from the current value
                        copies.forEach(function (copy, index) {
                           copy.set_value_from_sub_classes(value_approximation, true);
                        });
                    }
                    // TODO: determine if the following could be moved up into the conditional and replaced with return false;
                    return this.set_value_from_sub_classes(value_approximation, false);
                } catch (error) {
                    TT.UTILITIES.report_internal_error("Error while setting the value of an attribute widget: " + error);
                    return false;
                }
            };
            attribute_widget.is_attribute_widget = function () {
                return true;
            };
            attribute_widget.get_function_type = function (plural) {
                // function birds are ordinary numeric ones
                if (plural) {
                    return 'numbers';
                }
                return 'number';
            };
            return attribute_widget;
        }.bind(this);
        var create_string_attribute_widget = function (attribute_name, attribute_value) {
            var attribute_widget = TT.element.create(attribute_value);
            var widget_side_dropped_on_me = attribute_widget.widget_side_dropped_on_me;
            add_attribute_widget_functionality(attribute_name, attribute_widget);
            // its size should follow its text (e.g. "red" or "rgb(250, 200, 200)")
            // rather than stay the size of the first color and shrink the text to fit (issue #513)
            ['width', 'height'].forEach(function (dimension) {
                var style_attributes = attribute_widget.get_style_attributes();
                var index = style_attributes.indexOf(dimension);
                if (index >= 0) {
                    style_attributes.splice(index, 1);
                }
            });
            attribute_widget.set_HTML = function (new_value) {
                var copies = this_element_widget.get_original_copies()[attribute_name];
                var return_value;
                if (this.get_attribute_owner().set_attribute(this.attribute, new_value)) {
                    // if the new_value is different from the current value
                    copies.forEach(function (copy, index) {
                        return_value = copy.set_HTML_from_sub_classes(new_value);
                  });
                }
                return return_value;
            };
            attribute_widget.get_function_type = function (plural) {
                // function birds are like those for elements (not yet implemented)
                if (plural) {
                    return 'elements';
                }
                return 'element';
            };
            attribute_widget.widget_side_dropped_on_me = function (side_of_other, options) {
                // dropping text such as "red" or "#ff8000" on a color changes the color (issue #513)
                if (side_of_other.is_backside() || !side_of_other.is_element()) {
                    return widget_side_dropped_on_me.call(this, side_of_other, options);
                }
                if (options && options.event && this.robot_in_training()) {
                    this.robot_in_training().dropped_on(side_of_other, this);
                }
                this.set_HTML(side_of_other.get_text());
                if (!side_of_other.get_infinite_stack()) {
                    side_of_other.remove();
                }
                return true;
            };
            attribute_widget.set_additional_classes("toontalk-string-attribute-widget");
            return attribute_widget;
        }.bind(this);
        var type = attribute_type(attribute_name);
        var widget_copier;         // how the widget is copied without attribute widget enhancements
        var value_setter;          // how the widget's value is set
        var widget_update_display; // how widget updates display without attribute widget enhancements
        var $attribute_input, attribute_widget, original_copies, drag_listener;
        if (backside_element) {
            $attribute_input = $(backside_element).find(selector);
            if ($attribute_input.length > 0) {
                $attribute_input.get(0).toontalk_widget_side = this;
            }
        }
        if (type === 'number') {
            attribute_widget = create_numeric_attribute_widget(attribute_name, attribute_value);
            value_setter = attribute_widget.set_value_from_decimal.bind(attribute_widget);
            if (attributes_needing_updating.indexOf(attribute_name) >= 0) {
                this.on_update_display(function () {
                    attribute_widget.render_if_visible();
                    return true; // don't remove
                });
                if (attribute_name === 'left' || attribute_name === 'top') {
//                     if (additional_info && additional_info.to_be_on_backside_of) {
//                         owner = additional_info.to_be_on_backside_of[0]; // top of stack
//                     }
                    drag_listener =
                        function (event) {
                            // ensures numbers are updated as the element is dragged
                            var owner, top_level_position, attribute_value, left, top;
                            if (event.currentTarget.toontalk_widget_side !== attribute_widget.get_attribute_owner()) {
                                return;
                            }
                            owner = attribute_widget.get_attribute_owner();
                            event.stopPropagation();
                            top_level_position = $(owner.get_frontside_element()).closest(".toontalk-backside-of-top-level").offset();
                            if (!top_level_position) {
                                console.log("Unable to find top-level backside of an element for its position. Perhaps is 'visible' but not attached.");
                                top_level_position = {left: 0, top: 0};
                            }
                            left = event.pageX-top_level_position.left-(owner.drag_x_offset || 0);
                            top  = event.pageY-top_level_position.top -(owner.drag_y_offset || 0);
                            if (attribute_name === 'left') {
                                attribute_value = left;
                                owner.set_attribute('top', top);
                            } else {
                                attribute_value = top;
                                owner.set_attribute('left', left);
                            }
                            attribute_widget.set_value_from_decimal(attribute_value);
                            widget_update_display.call(attribute_widget);
                    };
                    attribute_widget.add_parent_of_frontside_change_listener(function (old_parent, new_parent) {
                        if (old_parent && old_parent.get_widget().is_element()) {
                            old_parent.get_frontside_element().removeEventListener('drag', drag_listener);
                        }
                        if (new_parent && new_parent.get_widget().is_element() && new_parent.get_frontside_element()) {
                            // TODO: get this to happen later when new_parent has a frontside_element
                            new_parent.get_frontside_element().addEventListener('drag', drag_listener);
                        }
                    });
                }
            }
        } else if (type === 'string') {
            attribute_widget = create_string_attribute_widget(attribute_name, attribute_value);
            value_setter = attribute_widget.set_HTML.bind(attribute_widget);
        } else {
            TT.UTILITIES.report_internal_error("Unrecognized attribute type: " + type + " for " + attribute_name);
            return;
        }
        // a change to any of the copies is instantly reflected in all
        original_copies = this.get_original_copies()[attribute_name];
        if (original_copies) {
            original_copies.push(attribute_widget);
        } else {
            this.get_original_copies()[attribute_name] = [attribute_widget];
        }
        return attribute_widget;
    };

    TT.creators_from_json["attribute_widget"] = function (json, additional_info) {
        if (!json) {
            // cyclic references handled in another manner so don't split its creation into two phases
            // TODO: determine if it is better to rely upon this and remove the special support for cycles caused by attribute widgets
            return;
        }
        var element_widget = TT.UTILITIES.create_from_json(json.element, additional_info);
        return element_widget.create_attribute_widget(json.attribute_name, additional_info);
    };

    // for backwards compatibility:
    TT.creators_from_json["attribute_number"] = TT.creators_from_json["attribute_widget"];

    element.on_backside_hidden = function () {
        this.get_style_attributes().forEach(function (attribute) {
            var attribute_widget = this.get_attribute_widget_in_backside_table(attribute, true);
            if (attribute_widget) {
                attribute_widget.set_visible(false);
            }
        }.bind(this));
    };

    element.toString = function (to_string_info) {
        var scale_or_quote_html, image_description, children, text, description, source_URL;
        if (this.get_erased()) {
            if (this.get_erased() === 'anything') {
                return "anything";
            }
            return "any element";
        }
        scale_or_quote_html = function (html) {
           var style = "";
           var replace_attribute = function (attribute_name, html, new_value) {
               var attribute_index = html.indexOf(attribute_name + "=");
               var space_index, first_quote_index, second_quote_index;
               if (attribute_index >= 0) {
                   first_quote_index = html.indexOf("'", attribute_index);
                   if (first_quote_index >= 0) {
                       second_quote_index = html.indexOf("'", first_quote_index+1);
                   }
                   if (second_quote_index >= 0) {
                       return html.substring(0, attribute_index) + attribute_name + "=" + new_value + html.substring(second_quote_index+1);
                   }
               }
               // no old value so add a new pair
               space_index = html.indexOf(' ');
               return html.substring(0, space_index+1) + attribute_name + "=" + new_value + " " + html.substring(space_index+1);
           };
           var first_space, iframe_index;
           if (html.length > 1 && html.charAt(0) === '<') {
                if (html.indexOf("<img ") === 0) {
                    return "<img width='60' height='40' " + html.substring(4);
                } else if (this.is_image_element() ) {
                    // if an image then scale it
                    style = "style='width: 60px; height: 40px;'";
                } else if (html.indexOf("<iframe ") >= 0) {
                    iframe_index = html.indexOf("<iframe ");
                    return replace_attribute('width', replace_attribute('height', html, "'60'"), "'80'");
                }
                if (to_string_info && to_string_info.inside_tool_tip) {
                    style += " class='toontalk-widget-in-tool-tip'";
                }
                return "<div " + style + ">" + html + "</div>";
           }
           // else is a plain string so quote it
           return '"' + html + '"';
        }.bind(this);
        image_description = function () {
            // if image returns alt if known otherwise default string
            var html = this.get_HTML();
            var alt_index = html.indexOf("alt=");
            var end_quote_index;
            if (alt_index >= 0) {
                end_quote_index = html.indexOf("'", alt_index+5);
                if (end_quote_index >= 0) {
                    return "(" + html.substring(alt_index+5, end_quote_index) + ")";
                }
            }
            return "";
        }.bind(this);
        children = this.get_children();
        if (to_string_info && !to_string_info.inside_tool_tip && to_string_info.role !== "conditions") {
            if (to_string_info.for_json_div) {
                // don't risk confusing things with a comment that might interfere with the HTML
               return "";
            } else {
                description = image_description();
                if (!description) {
                    source_URL = this.get_source_URL();
                    if (source_URL) {
                        description = "whose text is the contents of " + source_URL;
                    } else {
                        text = this.get_text();
                        if (text) {
                            description = '"' + text + '"';
                        } else {
                            description = "";
                        }
                    }
                }
            }
        } else {
            description = scale_or_quote_html(this.get_HTML());
        }
        if (children && children.length > 0) {
            description += " with " + TT.UTILITIES.describe_widgets(children) + " on top";
        }
        return "the element " + description;
    };

    element.get_type_name = function (plural) {
        if (plural) {
            return "elements";
        }
        return "element";
    };

    element.get_help_URL = function () {
        return "docs/manual/elements.html";
    };

    element.get_json = function (json_history, callback, start_time, depth) {
        // don't want them to appear where they were in the source page
        // need to revisit this since sometimes we want left and top
        // maybe when loading don't obey their values
        var attributes = this.get_style_attributes();
        var json_attributes = [];
        var html = TT.UTILITIES.remove_z_index(this.get_HTML()); // z-index is transient
        var html_encoded = encodeURIComponent(html);
        // don't bother to share short HTMLs
        var html_worth_sharing = html.length >= 100;
        var children_json = [];
        var html_encoded_or_shared, html_index, new_callback;
        if (html_worth_sharing) {
            if (!json_history.shared_html) {
                json_history.shared_html = [];
            }
            html_index = json_history.shared_html.indexOf(html_encoded);
            if (html_index < 0) {
                // break up very long strings to avoid parsing problems on systems that turncate very long HTML lines
                html_index = json_history.shared_html.push(TT.UTILITIES.string_to_array(html_encoded, 100))-1;
            }
            html_encoded_or_shared = {shared_html_index: html_index};
        } else {
            html_encoded_or_shared = TT.UTILITIES.string_to_array(html_encoded, 100);
        }
        new_callback = function () {
            var attributes_backsides = [];
            var attributes_backsides_callback =
                function (index) {
                    var next_backside_widget_callback = function () {
                        attributes_backsides_callback(index+1);
                    };
                    var attribute_name, backside_widget, backside_widgets_json, next_attribute_callback;
                    if (index >= attributes.length) {
                        callback({type: "element",
                                  // z-index info is temporary and should not be captured here
                                  html:                  html_encoded_or_shared,
                                  attributes:            attributes,
                                  attribute_values:      attributes.map(this.get_attribute.bind(this)),
                                  attributes_backsides:  attributes_backsides,
                                  additional_classes:    this.get_additional_classes(),
                                  children:              this.get_children().length > 0 && children_json,
                                  // break up very long strings to avoid parsing problems on systems that turncate very long HTML lines
                                  sound_effect:          this.get_sound_effect() && TT.UTILITIES.string_to_array(this.get_sound_effect().src, 100),
                                  video:                 this.get_video_object() && TT.UTILITIES.string_to_array(this.get_video_object().src, 100),
                                  ignore_pointer_events: this.get_ignore_pointer_events() ? true : undefined, // undefined means no attribute value pair saving space
                                  source_URL:            this.get_source_URL(),
                                  pen:                   this.get_pen()
                                 },
                                 start_time,
                                 depth+1,
                                 json_history);
                         return;
                    }
                    attribute_name = attributes[index];
                    backside_widget = this.get_attribute_widget_in_backside_table(attribute_name, true);
                    if (backside_widget) {
                        backside_widgets_json = [];
                        attributes_backsides.push(backside_widgets_json);
                        TT.UTILITIES.get_json_of_array(backside_widget.get_backside_widgets(), backside_widgets_json, 0, json_history, next_backside_widget_callback, start_time, depth+1);
                    } else {
                        attributes_backsides.push(null);
                        next_backside_widget_callback();
                    }
                }.bind(this);
                attributes_backsides_callback(0);
        }.bind(this);
        if (this.get_children().length > 0) {
            TT.UTILITIES.get_json_of_array(this.get_children(), children_json, 0, json_history, new_callback, start_time, depth+1);
        } else {
            new_callback();
        }
    };

    TT.creators_from_json["element"] = function (json, additional_info) {
        var html, children, is_child, ignore_attributes, reconstructed_element, error_message;
        if (!json) {
            // no possibility of cyclic references so don't split its creation into two phases
            return;
        }
        if (Array.isArray(json.html)) {
            json.html = json.html.join("");
        }
        html = decodeURIComponent(typeof json.html === 'string' ? json.html : additional_info.shared_html && additional_info.shared_html[json.html.shared_html_index]);
        if (json.children) {
            is_child = additional_info.is_child;
            additional_info.is_child = true;
            children = TT.UTILITIES.create_array_from_json(json.children, additional_info);
            // restore is_child flag
            additional_info.is_child = is_child;
        }
        if (html === undefined) {
            if (typeof json.html === 'string') {
                // internal error
                error_message = "No json.html recreating an element widget.";
            } else {
                error_message = "additional_info.shared_html missing while recreating an element widget.";
            }
            if (TT.debugging) {
                html = error_message;
            } else {
                throw new Error(error_message);
            }
        }
        if (json.sound_effect && Array.isArray(json.sound_effect)) {
            // was broken into managable lines - restoring it here
            json.sound_effect = json.sound_effect.join("");
        }
        if (json.video && Array.isArray(json.video)) {
            // was broken into managable lines - restoring it here
            json.video = json.video.join("");
        }
        reconstructed_element = element.create(html, json.attributes, json.description, children, json.sound_effect, json.video, json.ignore_pointer_events);
        if (additional_info && additional_info.event) {
            // perhaps should check that event is a drop event
            // drop event location has priority over these settings
            ignore_attributes = ["left", "top"];
        } else {
            ignore_attributes = [];
        }
        json.attribute_values.forEach(function (value, index) {
            var attribute_name = json.attributes[index];
            var backside_widgets_of_attribute_json = json.attributes_backsides && json.attributes_backsides[index];
            var attribute_widget;
            if (is_pen_attribute(attribute_name)) {
                if (!json.pen) {
                    // e.g. written by hand -- otherwise restored from json.pen below
                    reconstructed_element.set_pen_attribute(attribute_name, value);
                }
            } else if (additional_info.is_child || ignore_attributes.indexOf(attribute_name) < 0) {
                if (value === 0 && (attribute_name === 'width' || attribute_name === 'height')) {
                    // ignore 0 values for width or height
                } else {
                    if (attribute_type(attribute_name) === 'string') {
                        reconstructed_element.add_to_css(attribute_name, repaired_string_attribute(attribute_name, value));
                    } else {
                        reconstructed_element.add_to_css(attribute_name, value_in_pixels(value) || value);
                    }
                }
            }
            if (backside_widgets_of_attribute_json) {
                attribute_widget = reconstructed_element.get_attribute_widget_in_backside_table(attribute_name, false, additional_info);
                TT.UTILITIES.add_backside_widgets_from_json(attribute_widget, backside_widgets_of_attribute_json, additional_info);
            }
        }.bind(this));
        if (json.pen) {
            reconstructed_element.set_pen(json.pen);
        }
        if (json.additional_classes) {
            reconstructed_element.set_additional_classes(json.additional_classes);
        }
        if (json.source_URL) {
            // this used to refresh twice -- once in set_source_URL and then again
            reconstructed_element.set_source_URL(json.source_URL, true);
            if (!reconstructed_element.get_sound_effect()) {
                // a sound from a URL is already loaded by its Audio object (issue #351)
                reconstructed_element.refresh();
            }
        }
        if (children) {
            TT.UTILITIES.when_attached(function () {
                 children.forEach(function (child, index) {
                    var view = json.children[index] && json.children[index].widget && json.children[index].widget.view;
                    if (view) {
                        TT.UTILITIES.set_css(child.get_frontside_element(true),
                                             {left: view.frontside_left,
                                              top:  view.frontside_top});
                    }
                });
            });
        }
        return reconstructed_element;
    };

    element.create_attribute_path = function (attribute_widget, robot) {
        var path_to_element_widget = TT.path.get_path_to(attribute_widget.element_widget, robot, true);
        return this.extend_attribute_path(path_to_element_widget, attribute_widget.attribute);
    };

    element.refresh = function () {
        if (this.get_source_URL()) {
            TT.UTILITIES.create_widget_from_URL(this.get_source_URL(),
                                                function (up_to_date_element) {
                                                    if (up_to_date_element) {
                                                        this.set_HTML(up_to_date_element.get_HTML());
                                                        if (up_to_date_element.get_sound_effect()) {
                                                            // the URL of a sound was changed (issue #351)
                                                            if (this.get_sound_effect()) {
                                                                this.get_sound_effect().pause();
                                                            }
                                                            this.set_sound_effect(up_to_date_element.get_sound_effect());
                                                        }
                                                    }
                                                }.bind(this));
        }
    };

    element.extend_attribute_path = function (path_to_element_widget, attribute_name) {
       return {
            dereference_path: function (robot) {
                // if the robot is running on the backside of a widget that is on the backside of the top_level_context
                // then use the top_level_context
                var element_widget = path_to_element_widget.dereference_path(robot, (robot.get_top_level_context() || robot.get_context()));
                return element_widget && element_widget.get_widget().get_attribute_widget_in_backside_table(attribute_name);
            },
            toString: function (to_string_info) {
                // to_string_info is passed on so that an element this robot made is described as "the new element" (issue #426)
                return "the '" + attribute_name + "' property of " + TT.path.toString(path_to_element_widget, to_string_info);
            },
            get_json: function (json_history, callback, start_time, depth) {
                var element_widget_path_callback = function (element_widget_path_json, start_time, depth) {
                    callback({type: "path_to_style_attribute",
                              attribute: attribute_name,
                              element_widget_path: element_widget_path_json},
                             start_time,
                             depth+1);
                };
                TT.path.get_json(path_to_element_widget, json_history, element_widget_path_callback, start_time, depth+1);
            }};
    };

    TT.creators_from_json["path_to_style_attribute"] = function (json, additional_info) {
        var element_widget_path = TT.UTILITIES.create_from_json(json.element_widget_path, additional_info);
        return element.extend_attribute_path(element_widget_path, json.attribute);
    };

    element.set_size_attributes = function (width, height, update_regardless) {
        if (update_regardless) {
            this.add_to_css('width',  width);
            this.add_to_css('height', height);
        } else {
            this.set_attribute('width',  width);
            this.set_attribute('height', height);
        }
        TT.UTILITIES.set_timeout(function () {
            this.render_if_visible();
            // -20 for top margin
            $(this.get_frontside_element()).find("iframe").attr('width',  width)
                                                          .attr('height', height-20);
        }.bind(this));
    };

    element.set_location_attributes = function (left, top) {
        // placing a picture (e.g. dropping it after dragging it) doesn't draw (issue #411)
        this.pen_lifted = true;
        try {
            this.set_attribute('left', left);
            this.set_attribute('top',  top);
        } finally {
            this.pen_lifted = false;
        }
    };

    element.receive_HTML_from_dropped = function (dropped) {
        var new_text = dropped.get_text && dropped.get_text();
        dropped.remove();
        if (this.set_HTML(new_text)) {
            return this.get_text();
        }
    };

    element.receive_URL_from_dropped = function (dropped) {
        var new_text = dropped.get_text();
        if (this.set_source_URL(new_text)) {
            return this.get_source_URL();
        }
    };

    element.add_style_attribute = function (attribute) {
        var style_attributes = this.get_style_attributes();
        var frontside_element;
        if (style_attributes.indexOf(attribute) < 0) {
           style_attributes.push(attribute);
           // update the backside during drag if 'left' or 'top' are attributes
           if (attribute === 'left') {
               frontside_element = this.get_frontside_element();
               frontside_element.addEventListener('drag', function (event) {
                   var backside_element  = this.get_backside_element(true);
                   var frontside_element = this.get_frontside_element();
                   if (backside_element && frontside_element) {
                       $(backside_element).find(".toontalk-element-left-attribute-input").val(event.originalEvent.clientX);
                   }

               }.bind(this));
           } else if (attribute === 'top') {
               frontside_element = this.get_frontside_element();
               frontside_element.addEventListener('drag', function (event) {
                   var backside_element  = this.get_backside_element(true);
                   var frontside_element = this.get_frontside_element();
                   if (backside_element && frontside_element) {
                       $(backside_element).find(".toontalk-element-top-attribute-input").val(event.originalEvent.clientY);
                   }
               }.bind(this));
           }
        }
        return true; // so robot knows this succeeded
    };
    element.remove_style_attribute = function (attribute) {
        var style_attributes = this.get_style_attributes();
        var index = style_attributes.indexOf(attribute);
        if (index >= 0) {
            style_attributes.splice(index, 1);
            this.get_backside().update_style_attribute_chooser();
        }
        return true; // so robot knows this succeeded
    };

    return element;
}(window.TOONTALK));

window.TOONTALK.element_backside =
(function (TT) {
    "use strict";

    var update_style_attributes_table = function (table, element_widget, backside) {
        var style_attributes, frontside_element;
        if (!backside.visible()) {
            return;
        }
        style_attributes = element_widget.get_style_attributes();
        frontside_element = element_widget.get_frontside_element();
        $(table).empty();
        style_attributes.forEach(function (attribute) {
            var value = element_widget.get_attribute(attribute);
            var update_value = function (event) {
                element_widget.set_attribute(attribute, this.value.trim(), true);
            };
            var classes = "toontalk-element-attribute-input toontalk-element-" + attribute + "-attribute-input";
            var row = document.createElement("tr");
            var td  = document.createElement("td");
            var attribute_widget = backside.is_primary_backside() ?
                                   element_widget.get_attribute_widget_in_backside_table(attribute) :
                                   backside.get_widget().create_attribute_widget(attribute);
            var attribute_frontside_element = attribute_widget.get_frontside_element(true);
            var icon = create_attribute_icon(attribute);
            attribute_widget.set_parent_of_frontside(backside, false, true); // a white lie
            attribute_widget.set_infinite_stack(true);
            table.appendChild(row);
            row.appendChild(td);
            if (icon) {
                td.appendChild(icon);
            }
            td.appendChild(TT.UTILITIES.create_text_element(attribute));
            if (attribute_type(attribute) === 'string') {
                // colors can also be picked (issue #513)
                td.appendChild(create_color_chooser(attribute, element_widget, classes));
            }
            td = document.createElement("td");
            row.appendChild(td);
            attribute_widget.set_visible(true);
            $(attribute_frontside_element).addClass("toontalk-element-attribute");
            td.appendChild(attribute_frontside_element);
        });
    };

    var create_attribute_icon = function (attribute) {
        // a small picture of what the attribute is about (issue #305)
        // the element is gray and what the attribute changes is highlighted
        // returns undefined if there isn't one for this attribute
        var box  = "<rect x='4' y='4' width='12' height='12' class='toontalk-icon-element'/>";
        var line = function (x1, y1, x2, y2, width) {
            return "<path d='M" + x1 + " " + y1 + "L" + x2 + " " + y2 + "' stroke-width='" + (width || 2) + "' class='toontalk-icon-line'/>";
        };
        var shape = function (path) {
            return "<path d='" + path + "' class='toontalk-icon-shape'/>";
        };
        var letter = function (x, y, size, highlighted, weight) {
            return "<text x='" + x + "' y='" + y + "' font-size='" + size + "' font-weight='" + (weight || "normal") +
                   "' class='" + (highlighted ? "toontalk-icon-shape" : "toontalk-icon-gray-shape") + "'>A</text>";
        };
        var pen = function (class_name) {
            return "<path d='M7 13L14 2L17 4L10 15L6.500 16.500Z' class='" + class_name + "'/>";
        };
        var pictures = {"left":   box + line(4, 2, 4, 18, 3),
                        "top":    box + line(2, 4, 18, 4, 3),
                        "width":  box + line(5, 10, 15, 10) + shape("M1 10L6 6V14Z") + shape("M19 10L14 6V14Z"),
                        "height": box + line(10, 5, 10, 15) + shape("M10 1L6 6H14Z") + shape("M10 19L6 14H14Z"),
                        "z-index": "<rect x='2' y='2' width='11' height='11' class='toontalk-icon-element'/>" + shape("M7 7H18V18H7Z"),
                        "background-position": "<rect x='2' y='2' width='16' height='16' class='toontalk-icon-element'/>" + shape("M9 9H16V16H9Z") + line(2, 12.5, 8, 12.5, 1) + line(12.5, 2, 12.5, 8, 1),
                        "background-color": shape("M2 2H18V18H2Z") + "<text x='5.500' y='14.500' font-size='13' class='toontalk-icon-light-shape'>A</text>",
                        "color":       letter(5, 14, 14, true) + "<path d='M3 18H17' stroke-width='2' class='toontalk-icon-gray-line'/>",
                        "opacity":     shape("M2 2H8V18H2Z") + "<g opacity='.500'>" + shape("M8 2H13V18H8Z") + "</g><g opacity='.200'>" + shape("M13 2H18V18H13Z") + "</g>",
                        "font-size":   letter(0, 17, 10, false) + letter(7, 17, 19, true),
                        "font-weight": letter(0, 16, 15, false) + letter(9, 16, 15, true, "900"),
                        "display":     "<path d='M3 3H17V17H3Z' stroke-dasharray='3 2' stroke-width='1.500' class='toontalk-icon-line'/>" + "<path d='M7 7H13V13H7Z' class='toontalk-icon-element'/>",
                        "visibility":  "<path d='M1 10Q10 1 19 10Q10 19 1 10Z' stroke-width='1.500' class='toontalk-icon-line'/><circle cx='10' cy='10' r='3' class='toontalk-icon-shape'/>",
                        "rotate":      "<g transform='rotate(20 10 11)'><rect x='6' y='7' width='8' height='8' class='toontalk-icon-element'/></g>" +
                                       "<path d='M3 12A8 8 0 0 1 15 4.500' stroke-width='2' class='toontalk-icon-line'/>" + shape("M18.500 6.500L13 7.500L15.500 1.500Z"),
                        "skewX":       "<path d='M2 4H13L18 16H7Z' class='toontalk-icon-element'/>" + line(2, 4, 7, 16) + line(13, 4, 18, 16),
                        "skewY":       "<path d='M4 2V13L16 18V7Z' class='toontalk-icon-element'/>" + line(4, 2, 16, 7) + line(4, 13, 16, 18),
                        "transform-origin-x": box + line(1, 10, 19, 10, 1) + "<circle cx='10' cy='10' r='3' class='toontalk-icon-shape'/>",
                        "transform-origin-y": box + line(10, 1, 10, 19, 1) + "<circle cx='10' cy='10' r='3' class='toontalk-icon-shape'/>",
                        "pen-down":    pen("toontalk-icon-shape") + "<path d='M1 18H12' stroke-width='1.500' class='toontalk-icon-gray-line'/>",
                        "pen-color":   pen("toontalk-icon-element") + line(1, 18, 14, 18),
                        "pen-width":   line(2, 3, 18, 3, 1) + line(2, 8, 18, 8, 3) + line(2, 15, 18, 15, 6)};
        var icon;
        if (!pictures[attribute]) {
            return;
        }
        icon = document.createElement("span");
        icon.className = "toontalk-attribute-icon notranslate";
        icon.translate = false; // some have a letter in them
        icon.setAttribute("aria-hidden", "true"); // the name of the attribute is next to it
        icon.innerHTML = "<svg viewBox='0 0 20 20'>" + pictures[attribute] + "</svg>";
        return icon;
    };

    var create_color_chooser = function (attribute, element_widget, classes) {
        var color_chooser = document.createElement("input");
        color_chooser.type = "color";
        color_chooser.className = classes + " toontalk-color-chooser";
        color_chooser.value = color_for_color_chooser(element_widget.get_attribute(attribute));
        color_chooser.addEventListener('input', function () {
            element_widget.set_attribute(attribute, color_chooser.value, true);
        });
        TT.UTILITIES.give_tooltip(color_chooser, "Click to choose my " + (attribute === 'color' ? "text color" : attribute) + ".");
        return color_chooser;
    };

    var create_show_attributes_chooser = function (attributes_chooser, element_widget) {
        var show_label = "Add or remove my style attributes";
        var show_title = "Click to add widgets for my style attributes.";
        var hide_label = "Hide my style attributes list";
        var hide_title = "Click to hide my list of attributes that can be added or removed.";
        var $show_chooser_button = $("<button>" + show_label + "</button>").button();
        var show_chooser_button_clicked =
            function (event) {
                if (TT.UTILITIES.visible_element(attributes_chooser)) {
                    $(attributes_chooser).hide();
                    $show_chooser_button.button("option", "label", show_label);
                    TT.UTILITIES.give_tooltip($show_chooser_button.get(0), show_title);
                } else {
                    $(attributes_chooser).show();
                    $show_chooser_button.button("option", "label", hide_label);
                    TT.UTILITIES.give_tooltip($show_chooser_button.get(0), hide_title);
                }
                if (element_widget.robot_in_training()) {
                    element_widget.robot_in_training().button_clicked(".toontalk-show-attributes-chooser-button", element_widget);
                }
            };
        $show_chooser_button.addClass("toontalk-show-attributes-chooser-button");
        $show_chooser_button.get(0).addEventListener('click', show_chooser_button_clicked);
        TT.UTILITIES.give_tooltip($show_chooser_button.get(0), show_title);
        return $show_chooser_button.get(0);
    };

    return {
        create: function (element_widget) {
            // TODO: determine if this should implement walk_children to the attributes in the table
            var backside = TT.backside.create(element_widget);
            var backside_element = backside.get_element();
            var html = element_widget.get_HTML();
            var attribute_table = document.createElement("table");
            var attributes_chooser = document.createElement("div");
            var show_attributes_chooser = create_show_attributes_chooser(attributes_chooser, element_widget);
            var advanced_settings_button = TT.backside.create_advanced_settings_button(backside, element_widget);
            var react_to_pointer_checkbox = TT.UTILITIES.create_check_box(true,
                                                                          "toontalk-react-to-pointer-check-box",
                                                                          "Normal response to mouse",
                                                                          "Uncheck this if you don't want the usual browser action to occur when clicked. Useful if this element normally responds to mouse clicks.");
            // conditional on URL parameter whether HTML or plain text
            // default is plain text (displayed and edited) (if there is any -- could be an image or something else)
            // full HTML editing but that is both insecure (could cleanse the HTML) and confusing to non-experts
            // but removing HTML is also confusing -- e.g. drop a link and then open it -- so default changed to true
            var edit_HTML = TT.get_boolean_option('element_html', true);
            var getter = edit_HTML ? "get_HTML" : "get_text";
            var generic_backside_update = backside.update_display.bind(backside);
            var generic_add_advanced_settings = backside.add_advanced_settings;
            var text, html_input, update_html, drop_handler,
                URL_input, update_URL, URL_drop_handler,
                $play_sound_effect_button, $play_video_button,
                sound_effect, audio_label_and_title,
                video_object, video_label_and_title,
                play_sound_effect_button_clicked, play_video_button_clicked,
                good_height;
            // need to ensure that it 'knows' its textContent, etc.
            // but if already initialized doing it again removes the element's parts (issue #349)
            element_widget.initialize_element(true);
            text = element_widget[getter]().trim();
            if (text.length > 0 && !element_widget.is_image_element()) {
                drop_handler = function (event) {
                    var dropped = TT.UTILITIES.input_area_drop_handler(event, element_widget.receive_HTML_from_dropped.bind(element_widget), element_widget);
                    if (dropped && element_widget.robot_in_training()) {
                        element_widget.robot_in_training().dropped_on_text_area(dropped, element_widget, {area_selector: ".toontalk-html-input",
                                                                                                          setter: 'receive_HTML_from_dropped',
                                                                                                          toString: "for the element's text"});
                    }
                };
                html_input = TT.UTILITIES.create_text_area(text, "toontalk-html-input", "My HTML is", "Type here to edit the text.", drop_handler, undefined, true);
                update_html = function (event) {
                    // replace character code 160 with ordinary space (32)
                    var new_text = html_input.button.value.trim().replace(/\xA0/g," ");
                    var frontside_element = element_widget.get_frontside_element();
                    var setter = edit_HTML ? "set_HTML" : "set_text";
                    if (element_widget[setter](new_text) && element_widget.robot_in_training()) {
                        element_widget.robot_in_training().edited(element_widget, {setter_name: setter,
                                                                                   argument_1: new_text,
                                                                                   toString: 'change the text to "' + new_text + '"',
                                                                                   button_selector: ".toontalk-html-input"});
                    }
                };
                // commented out the following since the resize handles for backside end up only applying to the HTML input element
//              $(html_input.container).resizable();
                $(html_input.container).css({width: "100%"});
                if (html_input.button.value.length <= 60) {
                    good_height = 2;
                } else if (html_input.button.value.length < 600) {
                    good_height = Math.ceil(html_input.button.value.length/60);
                } else {
                    good_height = 10;
                }
                $(html_input.button).css({width: "95%",
                                          height: good_height + "em"});
                html_input.button.addEventListener('change',   update_html);
                html_input.button.addEventListener('mouseout', update_html);
                if (element_widget.is_plain_text_element()) {
                    backside_element.appendChild(html_input.container);
                }
                if (element_widget.get_source_URL()) {
                    URL_drop_handler = function (event) {
                        var dropped = TT.UTILITIES.input_area_drop_handler(event, element_widget.receive_URL_from_dropped.bind(element_widget), element_widget);
                        if (dropped && element_widget.robot_in_training()) {
                            element_widget.robot_in_training().dropped_on_text_area(dropped, element_widget, {area_selector: ".toontalk-URL-input",
                                                                                                              setter: 'receive_URL_from_dropped',
                                                                                                              toString: "for the URL source of the " + (element_widget.get_sound_effect() ? "sound" : "text")});
                        }
                        event.stopPropagation();
                    };
                    update_URL = function (event) {
                        var new_text = URL_input.button.value.trim().replace(/\xA0/g," ");
                        var frontside_element = element_widget.get_frontside_element();
                        if (element_widget.set_source_URL(new_text) && element_widget.robot_in_training()) {
                            element_widget.robot_in_training().edited(element_widget, {setter_name: "set_source_URL",
                                                                                       argument_1: new_text,
                                                                                       toString: 'change the source URL to "' + new_text + '"',
                                                                                       button_selector: ".toontalk-URL-input"});
                        }
                    };
                    URL_input = TT.UTILITIES.create_text_input(element_widget.get_source_URL(),
                                                               "toontalk-URL-input",
                                                               "",
                                                               "Edit the URL where this " + (element_widget.get_sound_effect() ? "sound" : "text") + " comes from.",
                                                               undefined,
                                                               undefined,
                                                               URL_drop_handler);
                    URL_input.button.addEventListener('change',   update_URL);
                    URL_input.button.addEventListener('mouseout', update_URL);
                    backside_element.appendChild(URL_input.container);
                }
            }
            backside.update_style_attribute_chooser = function () {
                // the following could be made the default
                // but if TT.attribute_options is set use it instead
                var options = [{label: "Geometry attributes",
                                sub_menus: ["left", "top", "width", "height", "z-index", "background-position"]},
                               {label: "Color attributes",
                                sub_menus: ["background-color", "color", "opacity"]},
                               {label: "Font attributes",
                                sub_menus: ["font-size", "font-weight"]},
                               {label: "Visibility",
                                sub_menus: ["display", "visibility"]},
                               {label: "Transformations",
                                sub_menus: ["rotate", "skewX", "skewY", "transform-origin-x", "transform-origin-y"]},
                               {label: "Drawing",
                                sub_menus: ["pen-down", "pen-color", "pen-width"]}];
                var process_menu_item = function (option, menu_list, element_widget) {
                    var style_attributes = element_widget.get_style_attributes();
                    var already_added = style_attributes.indexOf(option) >= 0;
                    var title = "Click to add or remove the '" + option + "' style attribute from my backside.";
                    var check_box = TT.UTILITIES.create_check_box(already_added, "toontalk-style-attribute-check-box", option+"&nbsp;", title);
                    var additional_class = "toontalk-style-attribute-check-box-for-" + option;
                    var documentation_link = TT.UTILITIES.create_anchor_element("i", documentation_source(option));
                    var list_item = document.createElement("li");
                    var icon = create_attribute_icon(option);
                    var check_box_toggled = function (event) {
                        if (check_box.button.checked) {
                            element_widget.add_style_attribute(option);
                        } else {
                            element_widget.remove_style_attribute(option);
                        }
                        update_style_attributes_table(attribute_table, element_widget, element_widget.get_backside());
                        if (element_widget.robot_in_training()) {
                            element_widget.robot_in_training().edited(element_widget,
                                                                       {setter_name: (check_box.button.checked ? "add_style_attribute" : "remove_style_attribute"),
                                                                        argument_1: option,
                                                                        toString: (check_box.button.checked ? "add" : "remove") + " a widget for the " + option + " attribute of",
                                                                        button_selector: "." + additional_class});
                        }
                    };
                    $(documentation_link).addClass("toontalk-help-button notranslate toontalk-attribute-help-button");
                    $(documentation_link).css({color: "white"}); // ui-widget-content interferes with this
                    documentation_link.translate = false; // should not be translated
                    documentation_link.lang      = "en";
                    check_box.container.appendChild(documentation_link);
                    if (icon) {
                        check_box.container.insertBefore(icon, check_box.container.firstChild);
                    }
                    $(check_box.button).addClass(additional_class);
                    check_box.button.addEventListener('click', check_box_toggled);
                    check_box.button.addEventListener('touchstart', function (event) {
                                                                          check_box.button.checked = !check_box.button.checked;
                                                                          check_box_toggled(event)
                                                                          });
                    list_item.appendChild(check_box.container);
                    menu_list.appendChild(list_item);
                 };
                var process_options = function (sub_tree, menu_list, element_widget) {
                    var category_header, sub_menu_list;
                    if (typeof sub_tree === 'string') {
                        process_menu_item(sub_tree, menu_list, element_widget);
                    } else if (sub_tree.label) {
                        category_header = document.createElement("h3");
                        category_header.textContent = sub_tree.label;
                        sub_menu_list = document.createElement("ul");
                        menu_list.appendChild(category_header);
                        menu_list.appendChild(sub_menu_list);
                        process_options(sub_tree.sub_menus, sub_menu_list, element_widget);
                    } else {
                        // is an array
                        sub_tree.forEach(function (sub_sub_tree) {
                            process_options(sub_sub_tree, menu_list, element_widget);
                        });
                    }
                };
                if ($(attributes_chooser).is(".ui-accordion")) {
                    $(attributes_chooser).accordion('destroy');
                }
                $(attributes_chooser).empty();
                process_options(options, attributes_chooser, element_widget);
                $(attributes_chooser).accordion({active: 0,
                                                 heightStyle: "content"});
                return attributes_chooser;
            };
            backside.get_attributes_chooser = function () {
                return attributes_chooser;
            };
            backside.add_advanced_settings = function () {
                var $advanced_settings_table;
                generic_add_advanced_settings.call(backside);
                // advanced table added above
                $advanced_settings_table = $(backside_element).children(".toontalk-advanced-settings-table");
                if ($advanced_settings_table.length > 0) {
                    $advanced_settings_table.get(0).appendChild(react_to_pointer_checkbox.container);
                    $advanced_settings_table.get(0).appendChild(attributes_chooser);
                    $advanced_settings_table.get(0).appendChild(show_attributes_chooser);
                    if (html_input && !element_widget.is_plain_text_element()) {
                        $advanced_settings_table.get(0).appendChild(html_input.container);
                    }
                }
            };
            sound_effect = element_widget.get_sound_effect();
            if (sound_effect) {
                audio_label_and_title = function () {
                    if (!backside.visible()) {
                        return;
                    }
                    if (sound_effect.paused) {
                        TT.UTILITIES.give_tooltip($play_sound_effect_button.get(0), "Click to begin playing this sound.");
                        $play_sound_effect_button.button("option", "label", "Play sound");
                    } else {
                        TT.UTILITIES.give_tooltip($play_sound_effect_button.get(0), "Click to pause this sound.");
                        $play_sound_effect_button.button("option", "label", "Pause sound");
                    }
                };
                $play_sound_effect_button = $("<button>Play sound</button>").button();
                $play_sound_effect_button.addClass("toontalk-play-sound-effect-button");
                play_sound_effect_button_clicked =
                    function (event) {
                        if (sound_effect.paused) {
                            TT.UTILITIES.play_audio(sound_effect);
                            sound_effect.addEventListener('ended', audio_label_and_title);
                        } else {
                            sound_effect.pause();
                        }
                        audio_label_and_title();
                        if (element_widget.robot_in_training()) {
                            element_widget.robot_in_training().button_clicked(".toontalk-play-sound-effect-button", element_widget);
                        }
                    };
                $play_sound_effect_button.get(0).addEventListener('click', play_sound_effect_button_clicked);
                audio_label_and_title();
                backside_element.appendChild($play_sound_effect_button.get(0));
            } else if (element_widget.get_video_object()) {
                video_object = element_widget.get_video_object();
                video_label_and_title = function (event) {
                    if (!backside.visible()) {
                        return;
                    }
                    if (video_object.paused) {
                        TT.UTILITIES.give_tooltip($play_video_button.get(0), "Click to begin playing this video.");
                        $play_video_button.button("option", "label", "Play video");
                    } else {
                        TT.UTILITIES.give_tooltip($play_video_button.get(0), "Click to pause this video.");
                        $play_video_button.button("option", "label", "Pause video");
                    }
                };
                $play_video_button = $("<button>Play video</button>").button();
                $play_video_button.addClass("toontalk-play-video-button");
                play_video_button_clicked =
                    function (event) {
                        if (video_object.paused) {
                            video_object.play();
                            video_object.addEventListener('ended', video_label_and_title);
                        } else {
                             video_object.pause();
                        }
                        video_label_and_title();
                        if (element_widget.robot_in_training()) {
                            element_widget.robot_in_training().button_clicked(".toontalk-play-video-button", element_widget);
                        }
                    };
                $play_video_button.get(0).addEventListener('click', play_video_button_clicked);
                video_label_and_title();
                backside_element.appendChild($play_video_button.get(0));
            }
            backside.update_style_attribute_chooser();
            update_style_attributes_table(attribute_table, element_widget, backside);
            if (element_widget.get_style_attributes().length > 0) {
                backside_element.appendChild(attribute_table);
            } else if (!element_widget.is_plain_text_element()) {
                // neither the HTML nor the attributes are displayed
                backside_element.appendChild(TT.UTILITIES.create_text_element("No attributes enabled. Click the <span class='toontalk-button-style'>></span> button to see the advanced options."))
            }
            backside_element.appendChild(advanced_settings_button);
            $(attributes_chooser).hide();
            $(attributes_chooser).addClass("toontalk-attributes-chooser");
            backside.update_display = function () {
                if (html_input) {
                    $(html_input.button).val(element_widget[getter]());
                }
                update_style_attributes_table(attribute_table, element_widget, backside);
                if (TT.UTILITIES.visible_element(attributes_chooser)) {
                    backside.update_style_attribute_chooser();
                }
                element_widget.get_backside_widgets().forEach(function (widget) {
                    if (widget && widget.get_widget().is_attribute_widget()) {
                        widget.render_if_visible();
                    }
                });
                generic_backside_update();
            };
            // if the backside is hidden then so should be the attributes chooser
            $(backside_element).find(".toontalk-hide-backside-button").each(function (index, element) {
                element.addEventListener('click',
                                         function () {
                                             $(attributes_chooser).hide();
                                         });
            });
            react_to_pointer_checkbox.button.checked = !element_widget.get_ignore_pointer_events();
            react_to_pointer_checkbox.button.addEventListener('click', function () {
                element_widget.set_ignore_pointer_events(!react_to_pointer_checkbox.button.checked);
            });
            react_to_pointer_checkbox.button.addEventListener('touchstart', function () {
                react_to_pointer_checkbox.button.checked = !react_to_pointer_checkbox.button.checked;
                element_widget.set_ignore_pointer_events(!react_to_pointer_checkbox.button.checked);
            });
            return backside;
    }};
}(window.TOONTALK));

window.TOONTALK.element.function =
(function (TT) {
    var functions = TT.create_function_table();
    var describe = function (widget) {
        if (!widget) {
            return "an empty hole";
        }
        return TT.UTILITIES.add_a_or_an(widget.get_type_name())
    }
    functions.add_function_object(
        'join text',
        function (message, options) {
            var join = function () {
                var message_properties = arguments[arguments.length-1]; // last arg
                for (i = 0; i < arguments.length-1; i++) {
                    if (!arguments[i] || !arguments[i].get_text) {
                        functions.report_error("The 'join text' bird is unable to turn " + describe(arguments[i]) + " into text to join.", message_properties);
                        return;
                    }
                    joined_text += arguments[i].get_text();
                }
                return TT.element.create(joined_text);
            };
            var joined_text = "";
            return functions.typed_bird_function(message, join, [undefined], 'join', options);
        },
        "The bird will return with a new element that is made by joining all the elements and numbers.",
        "join",
        ['any number of numbers or elements']);
    functions.add_function_object(
        'part of text',
        function (message, options) {
            var substring = function (element_or_number, start_widget, end_widget, message_properties) {
                var start, end;
                if (!start_widget || !start_widget.to_float) {
                    functions.report_error("The 'part of text' bird is unable to find the text in the second hole. ", (message_properties || end_widget));
                    return;
                }
                start = Math.round(start_widget.to_float()-1);
                // last widget is the message_properties so if no end widget provided (box size is 3) then leave it undefined (meaning the rest of the string)
                end = end_widget && end_widget.to_float && Math.round(end_widget.to_float()-1);
                return TT.element.create(element_or_number.get_text().substring(start, end));
            };
            // arity is 2 to 3 since if end is missing it is the rest of the string
            return functions.typed_bird_function(message, substring, ['element', 'number', 'number'], 'part of text', options, 2, 3);
        },
        "The bird will return with a new element whose text is the part of the text of the first element (or number) beginning with the first number ending with the second number. 1 is for the first letter.",
        "part",
        ['an element followed by two postive numbers']);
     functions.add_function_object(
        'length of text',
        function (message, options) {
            var length = function (text_widget, message_properties) {
                if (!text_widget.get_text) {
                    functions.report_error("The 'length of text' bird could not turn " + describe(text_widget) + " into a text to find its length.", message_properties);
                    return;
                }
                return TT.number.create(text_widget.get_text().length);
            };
            return functions.typed_bird_function(message, length, [undefined], 'length of text', options, 1);
        },
        "The bird will return with a number that is length of the text of the first element (or number).",
        "length",
        ['an element or number']);
    functions.add_function_object(
        'text as number',
        function (message, options) {
            var text_to_number = function (text_widget, message_properties) {
                var text, number;
                if (!text_widget || !text_widget.get_text) {
                    functions.report_error("The 'text as number' bird could not turn " + describe(text_widget) + " into a text to turn it into a number.", message_properties);
                    return;
                }
                text = text_widget.get_text();
                var slashIndex = text.indexOf('/');
                if (slashIndex >= 0) {
                    number = TT.number.create(text.substring(0, slashIndex), text.substring(slashIndex+1, text.length));
                } else {
                    number = TT.number.create(0);
                    number.set_value_from_decimal(text);
                }
                return number;
            };
            return functions.typed_bird_function(message, text_to_number, [undefined], 'text as number', options, 1, 1);
        },
        "The bird will return with a number that has the same text as the element. Arithmetic can be done on the result unlike the original text.",
        "text as number",
        ['an element']);
    functions.add_function_object(
        'read page',
        function (message, options) {
            var read_URL = function (element_url, message_properties) {
                var url, url_callback;
                if (!element_url.get_text) {
                    functions.report_error("The 'read page' bird could not turn " + describe(element_url) + " into a text to use it as a URL.", message_properties);
                    return;
                }
                url = element_url.get_text();
                url_callback = function (text) {
                    var response;
                    if (text === null) {
                        text = "Unable to read " + url;
                    }
                    response = TT.element.create(text, [], "what was in " + url);
                    functions.process_response(response, message_properties, message, options);
                };
                TT.UTILITIES.download_file(url, url_callback);
            };
            // type checking should be extended so can say below any number of elements or numbers
            return functions.typed_bird_function(message, read_URL, ['element'], 'read page', options, 1, 1);
        },
        "The bird will return with the contents of the URL.",
        "read URL",
        ['an element containing a URL']);
    functions.add_function_object(
        'go to page',
        function (message, options) {
            var go_to_URL = function (element_url, message_properties) {
                if (this.robot_in_training()) { // this will be bound to the message given to the function bird
                    this.robot_in_training().display_message("Robot trained to replace current URL.");
                } else {
                    if (!element_url.get_text) {
                        functions.report_error("The 'go to page' bird could not turn " + describe(element_url) + " into a text to use it as a URL.", message_properties);
                        return;
                    }
                    window.location.assign(element_url.get_text());
                }
            };
            // type checking should be extended so can say below any number of elements or numbers
            return functions.typed_bird_function(message, go_to_URL, ['element'], 'replace page', options, 1, 1);
        },
        "The bird will cause the current page to be replaced by the new URL. The back button should return to the current page.",
        "page",
        ['an element containing a URL']);
    functions.add_function_object(
        'speak',
        TT.widget.get_speak_function(functions),
        "The bird will cause the browser to speak what is in the second box hole. "
        + "Other holes can have numbers describing the <a href='https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisUtterance'>volume, pitch, rate, voice_number, and language</a>. "
        + "Might do nothing in <a href='http://caniuse.com/#search=speech%20syn'>some browsers</a>.",
        "speak",
        ['a widget']);
    functions.add_function_object(
        'listen',
        TT.widget.get_listen_function(functions),
        "The bird will cause the browser to listen to the next thing said and give the words to the bird in the first hole. "
        + "If you put a number between 0 and 1 in the second hole then only recognitions with at least that confidence will be considered. "
        + "if you put in the third hole words or phrases separted by | then the recogniser will expect one of those words or phrases.",
        "listen",
        []);
    functions.add_function_object(
        'show message',
        // might this make sense to also be able to display non-text elements?
        function (message, options) {
            var display_message = function (widget, duration_widget, width_widget, height_widget, message_properties) {
                var options, frontside_element, width, height;
                if (duration_widget && duration_widget.to_float) {
                    // duration option is milliseconds but users probably prefer seconds
                    options = {duration: duration_widget.to_float()*1000};
                } else {
                    options = {duration: 10000}; // ten seconds
                }
                options.user_initiated = true;
                if (this.robot_in_training()) { // this will be bound to the message given to the function bird
                    this.robot_in_training().display_message("Robot trained to display: " + widget.get_text(), options);
                } else if (widget.is_plain_text_element()) {
                    TT.UTILITIES.display_message(widget.get_text(), options);
                } else {
                    frontside_element = widget.get_frontside_element();
                    if (widget.is_resizable()) {
                        widget.remove({do_not_remove_children: true});
                        width  = width_widget  ? width_widget.to_float()  : 240;
                        height = height_widget ? height_widget.to_float() : 80;
                        TT.UTILITIES.set_css(frontside_element,
                                             {width:  width,
                                              height: height,
                                              left: -1000,
                                              top:  -1000});
                        if (widget.set_size_attributes) {
                            widget.set_size_attributes(width, height);
                        }
                        document.body.appendChild(frontside_element);
                    }
                    widget.update_display();
                    setTimeout(function () {
                       // need the time out to be sure the element is fully rendered (including descendants)
                                   $(frontside_element).css({left: '',
                                                             top:  ''});
                                   TT.UTILITIES.display_message(frontside_element.outerHTML, options);
                                   $(frontside_element).remove();
                               },
                               1000);
                }
            };
            return functions.typed_bird_function(message, display_message, [undefined, 'number', 'number', 'number'], 'show message', options, 1, 4);
        },
        "The bird will cause what is in the second box hole to be displayed. The third hole can be a number indicating how many seconds the message should be displayed. The 4th and 5th hole can contain the width and height.",
        "display",
        ['a widget', 'number']);
    functions.add_function_object(
        'tool tip',
        // so programs can display help in their own way (issue #505)
        function (message, options) {
            var tool_tip = function (widget, message_properties) {
                var title = widget.get_title && widget.get_title();
                if (!title) {
                    functions.report_error("The 'tool tip' bird could not find a tool tip for " + describe(widget) + ".", message_properties);
                    return;
                }
                return TT.element.create(TT.UTILITIES.tool_tip_HTML(title), [], "the tool tip of " + describe(widget));
            };
            return functions.typed_bird_function(message, tool_tip, [undefined], 'tool tip', options, 1, 1);
        },
        "The bird will return with an element containing the tool tip of what is in the second box hole. A tool tip is the help shown when the mouse is over something.",
        "tool tip",
        ['a widget']);
    functions.add_function_object(
        'clear drawing',
        // wipes what pens have drawn (issue #411)
        function (message, options) {
            var clear = function () {
                var work_area_of = function (widget) {
                    var top_level = widget && widget.top_level_widget && widget.top_level_widget();
                    return top_level && top_level.get_backside_element && top_level.get_backside_element();
                };
                // the work area of the robot or bird that gave the message, or where the message was dropped
                var work_area = work_area_of(options && options.robot) ||
                                work_area_of(options && options.delivery_bird) ||
                                (options && options.event && options.event.target &&
                                 $(options.event.target).closest(".toontalk-backside-of-top-level").get(0));
                $(work_area || document).find("canvas.toontalk-drawing").each(function () {
                    // setting its width clears it
                    this.width = this.width;
                });
                // nothing is given to the bird
            };
            return functions.process_message(message, clear, options);
        },
        "The bird will wipe away everything that pens have drawn in this work area. Pictures draw when their 'pen-down' attribute is 1 and robots move them.",
        "clear",
        []);
    return functions.get_function_table();

}(window.TOONTALK));

}());
