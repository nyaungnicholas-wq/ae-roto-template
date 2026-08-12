// Clean shutdown. Closing without saving first avoids the "Save changes?" modal
// (window/layout changes alone mark the project dirty), which would otherwise
// block the quit and leave AE in the unclean state that blocks later -r runs.
(function quitAE() {
    try {
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e) {}
    try {
        app.quit();
    } catch (e) {}
})();
