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
    var add_files_tabs = function (widget, settings_panel) {
        TT.UTILITIES.create_local_files_table(function (local_files_table) {
            settings_panel.appendChild(TT.UTILITIES.create_tabs(["Programs stored in browser"], [local_files_table]));
            add_click_listeners(widget, local_files_table, settings_panel);
            // and add them if the table is redrawn since it may be showing other files
            $(local_files_table).on('draw.dt', function () {
                add_click_listeners(widget, local_files_table, settings_panel);
            });
        });
    };
    var save_program_to_file = function (widget) {
        TT.UTILITIES.get_json_top_level(widget, function (json) {
            var link = document.createElement('a');
            var json_string;
            try {
                json_string = JSON.stringify(json, TT.UTILITIES.clean_json);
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
    var open_program_from_file = function (widget, json_string, file_name, settings_panel) {
        var json;
        try {
            json = JSON.parse(json_string);
        } catch (ignore) {
            // reported below
        }
        if (!json || !json.semantic || json.semantic.type !== 'top_level') {
            widget.display_message("The file " + file_name + " doesn't hold a ToonTalk program. Choose a file made by Save to a file.");
            return;
        }
        // save the current program first since it may have changed
        widget.save(true, undefined, function () {
            name_for_program_from_file(file_name.replace(/\.json$/i, "") || "Program from a file",
                                       json_string,
                                       function (program_name) {
                                           widget.set_setting('program_name', program_name);
                                           widget.download_callback(function () {
                                               $(settings_panel).remove();
                                               widget.display_message("Opened " + file_name + ". The program's name is '" + program_name + "'.", {dont_log: true});
                                               // keep it in this browser too (if saving here automatically is on)
                                               widget.save();
                                           })(json_string);
                                       });
        });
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
    var close_settings = function (widget) {
        $(".toontalk-settings-panel").remove();
        widget.display_message("Your program was copied and the new copy's name is '" + widget.get_setting('program_name') + "'.", {dont_log: true});
    };
    var add_click_listeners = function (widget, table, settings_panel) {
        var program_click_handler = function (event) {
            var callback = function () {
                $(settings_panel).remove();
            };
            var saved_callback = function () {
                widget.set_setting('program_name', event.target.textContent);
                widget.load(callback);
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
                                                                             : "Check this if you would like ToonTalk to listen for voice commadns.");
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
                                                              widget.save(true, {local_storage: true});
                                                          });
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
                              widget.load(loaded_callback, nothing_to_load_callback);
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
                                 height: $(widget_element).height()+50,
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
          if (widget.get_setting('auto_save_to_local_storage')) {
              $(save_now_local).hide();
          }
          add_files_tabs(widget, settings_panel);
          widget_element.appendChild(settings_panel);
      }
    };

}(window.TOONTALK));

window.TOONTALK.DEFAULT_SETTINGS = {
    program_name:               "My first program",
    auto_save_to_local_storage: true
};
