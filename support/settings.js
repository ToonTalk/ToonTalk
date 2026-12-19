 /**
 * Implements ToonTalk's JavaScript functions shared between files
 * Authors: Ken Kahn
 * License: New BSD
 */

/*jslint browser: true, devel: true, plusplus: true, vars: true, white: true */

window.TOONTALK.SETTINGS =
(function (TT) {
    "use strict";
    // a program saved to a file holds the same JSON that this browser's storage keeps for it
    var program_file_extension = ".json";
    var create_save_status = function () {
        // says whether the program was saved (issue #252)
        var status = document.createElement('span');
        status.className = "toontalk-save-status ui-widget";
        status.setAttribute('role', 'status'); // so screen readers say it
        return status;
    };
    var save_to_browser = function (widget, status) {
        var program_name = widget.get_setting('program_name');
        var start_time   = Date.now();
        if (!program_name) {
            status.textContent = "Not saved. First give your program a name.";
            return;
        }
        status.textContent = "Saving...";
        widget.save(true, {local_storage: true}, function () {
            // look at what was stored rather than trust that it was
            TT.UTILITIES.retrieve_object(TT.UTILITIES.local_storage_program_meta_data_key(program_name), function (meta_data) {
                TT.UTILITIES.retrieve_string(TT.UTILITIES.local_storage_program_key(program_name), function (program) {
                    if (meta_data && meta_data.last_modified >= start_time && program && program.length === meta_data.file_size) {
                        status.textContent = "Saved " + program_name + " at " + new Date().toLocaleTimeString() + ".";
                    } else {
                        status.textContent = "Not saved!";
                    }
                });
            });
        });
    };
    var create_report_a_problem_link = function () {
        // opens a new GitHub issue with a few facts already filled in (issue #207)
        // the person reporting sees them and nothing is sent until they submit it
        var page = window.location.protocol.indexOf('http') === 0 ? window.location.origin+window.location.pathname : "a page on this computer";
        var body = "**What happened? Or what would you like?**\n\n\n" +
                   "**What did you do just before that?**\n\n\n" +
                   "---\nPage: " + page + "\nBrowser: " + navigator.userAgent + "\nWindow: " + window.innerWidth + " by " + window.innerHeight + "\n";
        var container = document.createElement('div');
        var link = document.createElement('a');
        link.href = "https://github.com/ToonTalk/ToonTalk/issues/new?body=" + encodeURIComponent(body);
        link.target = '_blank';
        link.rel = 'noopener';
        link.className = "toontalk-report-a-problem ui-widget";
        link.textContent = "Report a problem or suggest an improvement";
        TT.UTILITIES.give_tooltip(link, "Opens a page on GitHub where you can describe it. You need a (free) GitHub account. Nothing is sent until you submit it there.");
        container.appendChild(link);
        return container;
    };
    var add_files_tabs = function (widget, settings_panel) {
        TT.UTILITIES.create_local_files_table(function (local_files_table) {
            settings_panel.appendChild(TT.UTILITIES.create_tabs(["Programs stored in browser"], [local_files_table]));
            add_click_listeners(widget, local_files_table, settings_panel);
            // and add them if the table is redrawn since it may be showing other files
            $(local_files_table).on('draw.dt', function () {
                add_click_listeners(widget, local_files_table, settings_panel);
            });
            $(local_files_table).on('click', '.toontalk-delete-program-button', function (event) {
                delete_button_clicked(this, widget, local_files_table);
                event.stopPropagation();
            });
        }, widget.get_setting('program_name'));
    };
    var delete_button_clicked = function (button, widget, table) {
        // the first click asks and the second one deletes (issue #267)
        var row          = $(table).DataTable().row($(button).closest('tr'));
        var program_name = row.data().title;
        if (program_name === widget.get_setting('program_name')) {
            // its name was changed to this since the table was made
            widget.display_message("This is the program you are working on. Open another one first if you want to delete it.");
            return;
        }
        if (!$(button).is(".toontalk-delete-program-button-confirming")) {
            $(button).addClass("toontalk-delete-program-button-confirming");
            button.textContent = "Delete for good?";
            button.title = "Click again to delete '" + program_name + "'. This can't be undone.";
            setTimeout(function () {
                           // changed their mind
                           $(button).removeClass("toontalk-delete-program-button-confirming");
                           button.textContent = "Delete";
                           button.title = "Click to delete this program from this browser.";
                       },
                       5000);
            return;
        }
        TT.UTILITIES.delete_locally_stored_program(program_name, function () {
            row.remove().draw(false);
        });
    };
    var save_program_to_file = function (widget) {
        TT.UTILITIES.get_json_top_level(widget, function (json) {
            var link = document.createElement('a');
            var json_string;
            try {
                json_string = TT.UTILITIES.json_to_string(json);
            } catch (error) {
                widget.display_message("Unable to save your program to a file because of the error: " + error.message);
                return;
            }
            link.href = URL.createObjectURL(new Blob([json_string], {type: "application/json"}));
            link.download = widget.get_setting('program_name') + program_file_extension;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(function () {
                           URL.revokeObjectURL(link.href);
                       },
                       60000);
        });
    };
    var choose_program_file = function (widget, settings_panel) {
        var file_input = document.createElement('input');
        file_input.type   = 'file';
        file_input.accept = program_file_extension + ",application/json";
        file_input.style.display = 'none';
        file_input.addEventListener('change', function () {
            var file = file_input.files && file_input.files[0];
            var reader;
            $(file_input).remove();
            if (!file) {
                return;
            }
            reader = new FileReader();
            reader.onload = function () {
                open_program_from_file(widget, reader.result, file.name, settings_panel);
            };
            reader.onerror = function () {
                widget.display_message("Unable to read the file " + file.name + ".");
            };
            reader.readAsText(file);
        });
        // in the panel (and removed with it) since some browsers only open the chooser for an input in the page
        settings_panel.appendChild(file_input);
        file_input.click();
    };
    var address_of_program_file = function (url) {
        // the usual addresses of files on some sites are of a page about the file so use the address of the file itself
        return url.replace(/^https?:\/\/github\.com\/([^\/]+)\/([^\/]+)\/(?:blob|raw)\//i, "https://raw.githubusercontent.com/$1/$2/")
                  .replace(/^https?:\/\/gist\.github\.com\/([^\/]+)\/([0-9a-f]+)\/?(#.*)?$/i, "https://gist.githubusercontent.com/$1/$2/raw")
                  .replace(/^https?:\/\/www\.dropbox\.com\//i, "https://dl.dropboxusercontent.com/");
    };
    var open_program_from_web = function (widget, url) {
        // so a link can open ToonTalk with a program in it (issue #262)
        var unable_to_open = function (reason) {
            widget.display_message("Unable to open the program at " + TT.UTILITIES.escape_html(url) + ". " + TT.UTILITIES.escape_html(reason),
                                   {dont_log: true,
                                    duration: 30000}); // or until clicked
        };
        var address, file_name;
        try {
            address = new URL(address_of_program_file(url), window.location.href);
        } catch (ignore) {
            unable_to_open("It isn't a web address.");
            return;
        }
        if (address.protocol !== 'https:' && address.protocol !== 'http:') {
            unable_to_open("It isn't a web address.");
            return;
        }
        file_name = address.pathname.replace(/\/+$/, "").split('/').pop();
        try {
            file_name = decodeURIComponent(file_name);
        } catch (ignore) {
            // use it as it is
        }
        if (file_name === 'raw') {
            // e.g. a GitHub gist's address doesn't include the name of the file
            file_name = "Program from a link";
        }
        window.fetch(address.href, {credentials: 'omit', cache: 'no-cache'}).then(function (response) {
            if (!response.ok) {
                unable_to_open("The site answered " + response.status + " " + response.statusText + ".");
                return;
            }
            return response.text().then(function (json_string) {
                open_program_from_file(widget, json_string, file_name, undefined, true);
            });
        }, function (ignore) {
            unable_to_open("Either you aren't connected to the Internet or the site doesn't let other pages read its files. Files on GitHub can be read.");
        });
    };
    var open_program_in_address = function () {
        var url = TT.get_option('program');
        var tries_left = 100;
        var try_to_open = function () {
            var work_area = $(".toontalk-backside-of-top-level").get(0);
            var widget_side = work_area && TT.UTILITIES.widget_side_of_element(work_area);
            if (widget_side) {
                open_program_from_web(widget_side.get_widget(), url);
            } else if (tries_left > 0) {
                // still loading
                tries_left--;
                setTimeout(try_to_open, 100);
            }
        };
        if (typeof url === 'string' && url !== '') {
            try_to_open();
        }
    };
    var open_program_from_file = function (widget, json_string, file_name, settings_panel, from_link) {
        var json;
        var open_it = function () {
            name_for_program_from_file(file_name.replace(/\.json$/i, "") || "Program from a file",
                                       json_string,
                                       function (program_name) {
                                           widget.set_setting('program_name', program_name);
                                           widget.download_callback(function () {
                                               $(settings_panel).remove();
                                               widget.display_message("Opened " + TT.UTILITIES.escape_html(file_name) + ". The program's name is '" +
                                                                      TT.UTILITIES.escape_html(widget.get_setting('program_name')) + "'.",
                                                                      {dont_log: true});
                                               if (from_link) {
                                                   // so reloading the page continues with this program rather than starting with the original again
                                                   remember_option('program', '');
                                               }
                                               // keep it in this browser too (if saving here automatically is on)
                                               widget.save();
                                           })(json_string);
                                       });
        };
        try {
            json = JSON.parse(json_string);
        } catch (ignore) {
            // reported below
        }
        if (!json || !json.semantic || json.semantic.type !== 'top_level') {
            widget.display_message("The file " + TT.UTILITIES.escape_html(file_name) + " doesn't hold a ToonTalk program. " +
                                   (from_link ? "The link should be to a file made by Save to a file." : "Choose a file made by Save to a file."),
                                   from_link ? {duration: 30000} : undefined);
            return;
        }
        if (from_link) {
            // the page was just loaded so there is nothing to save
            open_it();
        } else {
            // save the current program first since it may have changed
            widget.save(true, undefined, open_it);
        }
    };
    var same_program = function (json_string_1, json_string_2) {
        // ignores positions and sizes since they are measured from the page and differ a little between saves
        var without_views = function (json_string) {
            return JSON.stringify(JSON.parse(json_string), function (key, value) {
                return key === 'view' ? undefined : value;
            });
        };
        try {
            return !!json_string_1 && without_views(json_string_1) === without_views(json_string_2);
        } catch (ignore) {
            return false;
        }
    };
    var name_for_program_from_file = function (name, json_string, callback) {
        // a different program in this browser with the same name isn't replaced: the file's program gets a name like "name (2)"
        TT.UTILITIES.get_all_locally_stored_program_names(function (all_program_names) {
            if (all_program_names.indexOf(name) < 0) {
                callback(name);
                return;
            }
            TT.UTILITIES.retrieve_string(TT.UTILITIES.local_storage_program_key(name), function (stored_json_string) {
                var count = 2;
                if (same_program(stored_json_string, json_string)) {
                    // nothing is lost by replacing it
                    callback(name);
                    return;
                }
                while (all_program_names.indexOf(name + " (" + count + ")") >= 0) {
                    count++;
                }
                callback(name + " (" + count + ")");
            });
        });
    };
    // Sound and speech (issue #427): each change works at once and is kept in the page's address,
    // like the options that reload the page, so reloading or bookmarking the page keeps it.
    // docs/manual/options.html lists the options.
    var remember_option = function (name, value) {
        var url;
        if (TT.CHROME_APP || !window.history || !window.history.replaceState) {
            return;
        }
        if (value === '') {
            url = TT.UTILITIES.remove_URL_parameter(window.location.href, name);
        } else {
            url = TT.UTILITIES.add_URL_parameter(window.location.href, name, encodeURIComponent(value));
        }
        window.history.replaceState(window.history.state, '', url);
    };
    var create_slider = function (label, title, minimum, maximum, step, value, class_name, changed) {
        var container     = document.createElement('div');
        var label_element = document.createElement('label');
        var slider        = document.createElement('input');
        var shown_value   = document.createElement('span');
        slider.type  = 'range';
        slider.min   = minimum;
        slider.max   = maximum;
        slider.step  = step;
        slider.value = value;
        slider.className = class_name + " toontalk-settings-slider";
        slider.id = TT.UTILITIES.generate_unique_id();
        label_element.htmlFor = slider.id;
        label_element.textContent = label + " ";
        shown_value.textContent = " " + slider.value;
        $(label_element).addClass("ui-widget");
        $(shown_value).addClass("ui-widget");
        slider.addEventListener('input', function () {
            shown_value.textContent = " " + slider.value;
        });
        slider.addEventListener('change', function () {
            changed(slider.value);
        });
        container.appendChild(label_element);
        container.appendChild(slider);
        container.appendChild(shown_value);
        TT.UTILITIES.give_tooltip(container, title);
        return container;
    };
    var create_voice_menu = function () {
        var container     = document.createElement('div');
        var label_element = document.createElement('label');
        var menu          = document.createElement('select');
        var fill_menu = function () {
            var chosen = TT.UTILITIES.chosen_voice_number();
            var suit_the_language = document.createElement('option');
            menu.innerHTML = '';
            suit_the_language.value = '';
            suit_the_language.textContent = "the usual one for the language";
            menu.appendChild(suit_the_language);
            window.speechSynthesis.getVoices().forEach(function (voice, index) {
                var option = document.createElement('option');
                option.value = voice.name;
                option.textContent = voice.name + " (" + voice.lang + ")";
                if (index+1 === chosen) {
                    option.selected = true;
                }
                menu.appendChild(option);
            });
        };
        menu.className = "toontalk-voice-menu";
        menu.id = TT.UTILITIES.generate_unique_id();
        label_element.htmlFor = menu.id;
        label_element.textContent = "Voice ";
        $(label_element).addClass("ui-widget");
        fill_menu();
        if (window.speechSynthesis.getVoices().length === 0) {
            // some browsers find their voices a little later
            window.speechSynthesis.addEventListener('voiceschanged', fill_menu);
        }
        menu.addEventListener('change', function () {
            TT.voice = menu.value;
            remember_option('voice', menu.value);
        });
        container.appendChild(label_element);
        container.appendChild(menu);
        TT.UTILITIES.give_tooltip(container, "Choose the voice ToonTalk and its speaking birds use. " +
                                             "If the page is translated to a language this voice doesn't speak, the usual voice for that language is used.");
        return container;
    };
    var create_sound_and_speech_settings = function () {
        var settings = document.createElement('div');
        var heading  = TT.UTILITIES.create_text_element("Sound and speech");
        var robots_say_steps;
        $(heading).css({"font-weight": 'bold',
                        "font-size": 24,
                        "color": "navy"});
        settings.className = "toontalk-sound-and-speech-settings";
        settings.appendChild(heading);
        settings.appendChild(create_slider("Volume", "How loud ToonTalk's sounds and speech are, from 0 (silent) to 100.",
                                           0, 100, 1, Math.round(TT.volume*100), "toontalk-volume-slider",
                                           function (value) {
                                               TT.UTILITIES.set_volume(+value);
                                               remember_option('volume', value);
                                           }));
        if (!window.speechSynthesis) {
            return settings;
        }
        settings.appendChild(create_voice_menu());
        settings.appendChild(create_slider("Pitch", "How high the voice is. 1 is the voice's own pitch; ToonTalk usually uses 1.2.",
                                           0.1, 2, 0.1, TT.pitch, "toontalk-pitch-slider",
                                           function (value) {
                                               TT.pitch = +value;
                                               remember_option('pitch', value);
                                           }));
        settings.appendChild(create_slider("Speed", "How fast the voice speaks. 1 is the voice's own speed; ToonTalk usually uses 0.75.",
                                           0.1, 2, 0.05, TT.rate, "toontalk-rate-slider",
                                           function (value) {
                                               TT.rate = +value;
                                               remember_option('rate', value);
                                           }));
        settings.appendChild(TT.UTILITIES.create_button("Try it",
                                                        "toontalk-try-voice-button",
                                                        "Click to hear how ToonTalk sounds with these choices.",
                                                        function () {
                                                            TT.UTILITIES.speak("Hello! This is how I sound now.");
                                                        }));
        robots_say_steps = TT.UTILITIES.create_check_box(!!TT.robots_say_steps,
                                                         "toontalk-robots-say-steps-check-box",
                                                         "Watched robots say what they do",
                                                         "Check this to hear each step a robot takes while you watch it, such as \"pick up the new number\".");
        $(robots_say_steps.button).on('change', function () {
            // issue #422
            TT.robots_say_steps = this.checked;
            remember_option('robots_say_steps', this.checked ? '1' : '');
        });
        settings.appendChild(robots_say_steps.container);
        return settings;
    };
    var create_robot_settings = function () {
        // one speed for every watched robot (issue #286)
        var settings      = document.createElement('div');
        var heading       = TT.UTILITIES.create_text_element("Robots");
        var label_element = document.createElement('label');
        var menu          = document.createElement('select');
        var unwatched       = document.createElement('div');
        var unwatched_label = document.createElement('label');
        var unwatched_menu  = document.createElement('select');
        var cycles          = [0, 30, 10, 5, 2, 1];
        $(heading).css({"font-weight": 'bold',
                        "font-size": 24,
                        "color": "navy"});
        [""].concat(TT.robot.speed_names()).forEach(function (name) {
            var option = document.createElement('option');
            option.value = name;
            option.textContent = name || "each robot's own speed";
            option.selected = name === (TT.robot_speed === undefined ? "" : TT.robot.speed_name(TT.robot_speed));
            menu.appendChild(option);
        });
        menu.className = "toontalk-robot-speed-menu";
        menu.id = TT.UTILITIES.generate_unique_id();
        label_element.htmlFor = menu.id;
        label_element.textContent = "Speed of the robots you watch ";
        $(label_element).addClass("ui-widget");
        menu.addEventListener('change', function () {
            TT.robot_speed = TT.robot.speed_named(menu.value);
            remember_option('robot_speed', menu.value);
        });
        // show what unwatched robots do one cycle at a time (issue #281)
        if (cycles.indexOf(TT.cycles_per_second) < 0) {
            // another number was given in the page's address
            cycles.push(TT.cycles_per_second);
        }
        cycles.forEach(function (cycles_per_second) {
            var option = document.createElement('option');
            option.value = cycles_per_second;
            option.textContent = cycles_per_second === 0 ? "as fast as they can" :
                                                           "showing each cycle, " + cycles_per_second + " a second";
            option.selected = cycles_per_second === TT.cycles_per_second;
            unwatched_menu.appendChild(option);
        });
        unwatched_menu.className = "toontalk-cycles-per-second-menu";
        unwatched_menu.id = TT.UTILITIES.generate_unique_id();
        unwatched_label.htmlFor = unwatched_menu.id;
        unwatched_label.textContent = "Robots you aren't watching run ";
        $(unwatched_label).addClass("ui-widget");
        unwatched_menu.addEventListener('change', function () {
            TT.cycles_per_second = +unwatched_menu.value;
            remember_option('cycles_per_second', TT.cycles_per_second || "");
        });
        unwatched.appendChild(unwatched_label);
        unwatched.appendChild(unwatched_menu);
        TT.UTILITIES.give_tooltip(settings, "Choose one speed for every robot you watch, or let each robot use the speed chosen on its own back. " +
                                            "Robots you aren't watching are usually so fast that you only see some of what they do. They can be slowed down to see all of it.");
        settings.className = "toontalk-robot-settings";
        settings.appendChild(heading);
        settings.appendChild(label_element);
        settings.appendChild(menu);
        settings.appendChild(unwatched);
        return settings;
    };
    var close_settings = function (widget) {
        $(".toontalk-settings-panel").remove();
        widget.display_message("Your program was copied and the new copy's name is '" + widget.get_setting('program_name') + "'.", {dont_log: true});
    };
    var unable_to_open = function (widget, previous_program_name) {
        // go on with the program that was open under its own name so the damaged one isn't written over (issue #107)
        var program_name = widget.get_setting('program_name');
        widget.set_setting('program_name', previous_program_name);
        widget.display_message("Sorry, '" + TT.UTILITIES.escape_html(program_name) + "' couldn't be opened. What was saved is damaged.", {dont_log: true});
    };
    var add_click_listeners = function (widget, table, settings_panel) {
        var program_click_handler = function (event) {
            var callback = function () {
                $(settings_panel).remove();
            };
            var saved_callback = function () {
                var previous_program_name = widget.get_setting('program_name');
                widget.set_setting('program_name', event.target.textContent);
                widget.load(callback, undefined, function () {
                    unable_to_open(widget, previous_program_name);
                });
            }.bind(this);
            // save before loading new program in case current program has changed
            widget.save(true, undefined, saved_callback);
        };
        var $elements_needing_click_handlers = $(table).find(".toontalk-file-load-button-without-click-handler");
        $elements_needing_click_handlers.each(function (index, element) {
            element.addEventListener('click', program_click_handler);
        });
        $elements_needing_click_handlers.removeClass("toontalk-file-load-button-without-click-handler");
    };

    // this file is loaded before ToonTalk is initialized
    document.addEventListener('toontalk_initialized', open_program_in_address);

    return {
      open: function (widget) {
          var settings_panel = document.createElement('div');
          var close_handler = function () {
              $(settings_panel).remove();
          };
          var widget_element = widget.get_backside_element();
          var current_program_name = widget.get_setting('program_name');
          var program_name         = TT.UTILITIES.create_text_input(current_program_name,
                                                             "toontalk-program-name-input",
                                                             "Current program name:",
                                                             "Edit this to change the name of your program",
                                                             "docs/manual/settings.html");
          var close_button         = TT.UTILITIES.create_close_button(close_handler, "Click to close the settings panel.");
          var reload_with_speech   = TT.UTILITIES.create_check_box(false,
                                                                   "toontalk-url-parameter-setting",
                                                                   TT.speak ? (TT.CHROME_APP ? "Turn off spoken help" : "Reload with speaking turned off")
                                                                            : (TT.CHROME_APP ? "Turn on spoken help" : "Reload with spoken help"),
                                                                   TT.speak ? "Check this if you no longer want spoken help."
                                                                            : "Check this if you would like ToonTalk to speak to you.");
          var reload_with_balloons = TT.UTILITIES.create_check_box(false,
                                                                   "toontalk-url-parameter-setting",
                                                                   TT.balloons ? (TT.CHROME_APP ? "Turn off help balloons" : "Reload with no balloon help")
                                                                               : (TT.CHROME_APP ? "Turn on help balloons" : "Reload with balloon help"),
                                                                   TT.balloons ? "Check this if you no longer want ToonTalk to display balloons giving tips and help."
                                                                               : "Check this if you would like ToonTalk to display balloons giving tips and help.");
          var reload_with_listen   = TT.UTILITIES.create_check_box(false,
                                                                   "toontalk-url-parameter-setting",
                                                                   TT.listen ? (TT.CHROME_APP ? "Turn off voice commands" : "Reload with voice commands turned off")
                                                                             : (TT.CHROME_APP ? "Turn on voice commands"
                                                                                              : "Reload with <a href='docs/manual/voice-commands.html' target = '_blank'>voice commands</a> turned on"),
                                                                   TT.listen ? "Check this if you no longer want ToonTalk to listen to voice commands."
                                                                             : "Check this if you would like ToonTalk to listen for voice commands.");
          var reload_with_translate = TT.UTILITIES.create_check_box(false,
                                                                   "toontalk-url-parameter-setting",
                                                                   TT.TRANSLATION_ENABLED ? (TT.CHROME_APP ? "Turn off translation from English" : "Reload with no translation from English")
                                                                                          : (TT.CHROME_APP ? "Turn on translation" : "Reload with over one hundred languages that ToonTalk can be translated to"),
                                                                   TT.TRANSLATION_ENABLED ? "Check this if you no longer want ToonTalk to display a choice of languages."
                                                                                          : "Check this if you would like ToonTalk to display a menu of languages for the interface to be translated to.");
          var heading              = TT.UTILITIES.create_text_element("Saving and loading options");
          var local_storage         = TT.UTILITIES.create_check_box(widget.get_setting('auto_save_to_local_storage'),
                                                             "toontalk-save-setting",
                                                             "Save automatically to this browser's local storage",
                                                             "Check this if you want your programs automatically saved in this browser's local storage.");
          var save_now_local       = TT.UTILITIES.create_button("Save to browser's storage now",
                                                          "toontalk-save-button",
                                                          "Click to save your program now to this browser's local storage.",
                                                          function () {
                                                              save_to_browser(widget, save_status);
                                                          });
          var save_status          = create_save_status();
          var save_to_file         = TT.UTILITIES.create_button("Save to a file",
                                                          "toontalk-save-to-file-button",
                                                          "Click to save your program to a file on this computer. You can open the file later in this or another browser, or give it to someone.",
                                                          function () {
                                                              save_program_to_file(widget);
                                                          });
          var open_file            = TT.UTILITIES.create_button("Open a file",
                                                          "toontalk-open-file-button",
                                                          "Click to open a program that was saved to a file.",
                                                          function () {
                                                              choose_program_file(widget, settings_panel);
                                                          });
          var files_row            = document.createElement('div');
          // create a div whose positioning isn't absolute
          // settings_panel needs to be absolute for at least z-index to work properly
          var contents_div = document.createElement('div');
          var program_name_changed =
              function () {
                  var new_program_name = program_name.button.value.trim();
                  var saved_callback;
                  var previous_program_name = current_program_name;
                  if (current_program_name !== new_program_name) {
                      saved_callback =
                          function () {
                              var loaded_callback =
                                  function () {
                                      // delay this since newly added widgets have yet to update their display (and z-index)
                                      setTimeout(function () {
                                                     $(settings_panel).css({"z-index": TT.UTILITIES.next_z_index()});
                                                 },
                                                 500);
                                  };
                              var nothing_to_load_callback = function () {
                                  // save with the new name and then close settings
                                  widget.save(true, undefined, function () {
                                                                   close_settings(widget);
                                                               });
                              };
                              current_program_name = new_program_name;
                              widget.set_setting('program_name', new_program_name);
                              widget.load(loaded_callback, nothing_to_load_callback, function () {
                                  unable_to_open(widget, previous_program_name);
                                  current_program_name        = previous_program_name;
                                  program_name.button.value = previous_program_name;
                              });
                       };
                       // save in case current program has changed
                       widget.save(true, undefined, saved_callback);
                  }
          };
          var reload_listener_function = function (parameter_name, current_value) {
              return function () {
                         window.location.assign(TT.UTILITIES.add_URL_parameter(window.location.href, parameter_name, current_value ? '0' : '1'));
              };
          }
          var change_setting_listener_function = function (parameter) {
              return function () {
                  TT.UTILITIES.set_parameter(parameter, !TT[parameter]);
              }
          };
          var setting_listener_function = function (url_parameter, toontalk_parameter) {
              if (TT.CHROME_APP) {
                  return change_setting_listener_function(toontalk_parameter);
              } else {
                  return reload_listener_function(url_parameter, TT[toontalk_parameter]);
              }
          }
          $(settings_panel).addClass("toontalk-settings-panel")
                           .css({width:  $(widget_element).width() +29,
                                 // as tall as the work area or as its contents, whichever is taller
                                 "min-height": $(widget_element).height()+50,
                                 left:  -2,
                                 top:  -25,
                                 // settings panel should be on top of everything
                                "z-index": 9999999});
          settings_panel.appendChild(close_button);
          program_name.button.addEventListener('change', program_name_changed);
          reload_with_speech.button   .addEventListener('click', setting_listener_function('speak',     'speak'));
          reload_with_listen.button   .addEventListener('click', setting_listener_function('listen',    'listen'));
          reload_with_balloons.button .addEventListener('click', setting_listener_function('balloons',  'balloons'));
          reload_with_translate.button.addEventListener('click', setting_listener_function('translate', 'TRANSLATION_ENABLED'));
          local_storage.button.addEventListener('click',
                                                function (event) {
                                                    // if turnning off auto-saving save one last time
                                                    // which also saves the new setting of save to local_storage
                                                    // if turnning on OK to begin autosaving immediately
                                                    widget.save(true, {auto_save_to_local_storage: local_storage.button.checked,
                                                                       local_storage: true});
                                                    widget.set_setting('auto_save_to_local_storage', local_storage.button.checked);
                                                    if (local_storage.button.checked) {
                                                        $(save_now_local).hide();
                                                    } else {
                                                        $(save_now_local).show();
                                                    }
                                                });
          settings_panel.appendChild(contents_div);
          $(heading).css({"font-weight": 'bold',
                          "font-size": 24,
                          "color": "navy"});
          contents_div.appendChild(reload_with_speech.container);
          contents_div.appendChild(reload_with_balloons.container);
          if (!TT.CHROME_APP) {
              // not clear why the following didn't work in Chrome App -- no results when speaking -- permissions documention doesn't metnion this
              contents_div.appendChild(reload_with_listen.container);
              // got various security errors trying to enable translate in Chrome App
              contents_div.appendChild(reload_with_translate.container);
          }
          contents_div.appendChild(create_robot_settings());
          contents_div.appendChild(create_sound_and_speech_settings());
          contents_div.appendChild(heading);
          contents_div.appendChild(program_name.container);
          if (!TT.CHROME_APP) {
              contents_div.appendChild(local_storage.container);
              files_row.appendChild(save_to_file);
              files_row.appendChild(TT.UTILITIES.create_space());
              files_row.appendChild(open_file);
              contents_div.appendChild(files_row);
          }
          local_storage.container.appendChild(TT.UTILITIES.create_space());
          local_storage.container.appendChild(save_now_local);
          local_storage.container.appendChild(save_status);
          contents_div.appendChild(create_report_a_problem_link());
          if (widget.get_setting('auto_save_to_local_storage')) {
              $(save_now_local).hide();
          }
          add_files_tabs(widget, settings_panel);
          widget_element.appendChild(settings_panel);
      }
    };

}(window.TOONTALK));

// a page's own defaults (set before it loads toontalk.js, spelled any way) come first (issue #427)
(function (built_in_defaults) {
    Object.keys(built_in_defaults).forEach(function (name) {
        if (window.TOONTALK.get_default_setting(name) === undefined) {
            window.TOONTALK.DEFAULT_SETTINGS[name] = built_in_defaults[name];
        }
    });
}({program_name:               "My first program",
   auto_save_to_local_storage: true}));
