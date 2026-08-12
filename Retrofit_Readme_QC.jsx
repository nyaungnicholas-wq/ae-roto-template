(function addRotoQCReadme() {
    if (!(app.project.activeItem instanceof CompItem)) {
        alert("Open the QC comp first, then run this script.");
        return;
    }

    var comp = app.project.activeItem;

    var i, layer, textValue, hasReadme = false;
    for (i = 1; i <= comp.numLayers; i++) {
        layer = comp.layer(i);
        if (layer.name === "README") {
            try {
                // .value is a TextDocument, not a string - read .text off it.
                textValue = String(layer.property("Source Text").value.text);
                if (textValue.indexOf("QC - MANUAL STEP") !== -1) {
                    hasReadme = true;
                    break;
                }
            } catch (e) {}
        }
    }
    if (hasReadme) {
        alert("README already present in " + comp.name + ".");
        return;
    }

    app.beginUndoGroup("Add QC README");

    var readmeText = [
        "QC - MANUAL STEP   (guide layer, never renders)",
        "",
        "Levels channel-to-Alpha is NOT scripted: the channel dropdown",
        "index is not stable across builds. Set it by hand.",
        "",
        "   HOLE FINDER   Levels > Channel: Alpha > Input Black 250",
        "                 the subject interior must stay solid",
        "   LEAK FINDER   Levels > Channel: Alpha > Input White 5",
        "                 the exterior must stay empty",
        "",
        "BACKGROUNDS - enable ONE at a time:",
        "   QC_BG_GREY50 ... orientation only",
        "   QC_BG_BLACK .... exposes WHITE fringe",
        "   QC_BG_WHITE .... exposes BLACK fringe",
        "   QC_BG_RED ...... exposes colour contamination",
        "   (the transparency grid is poor QC - its mid-grey hides both)",
        "",
        "DIFFERENCE TEST - run this on every version:",
        "   Enable QC_DIFF_ROTO and QC_DIFF_SOURCE together.",
        "   The result must be pure black. Anything visible means the",
        "   matte altered pixels it should not have.",
        "",
        "CHECK FOR:",
        "   edge chatter / crawl        black fringe",
        "   matte flicker               white fringe",
        "   alpha holes                 missing motion blur",
        "   background leakage          over- and under-feathering",
        "   colour contamination        subject cut-off"
    ].join("\r");

    var readmeLayer = comp.layers.addText(readmeText);
    readmeLayer.name = "README";

    try { readmeLayer.guideLayer = true; } catch (e) {}
    try { readmeLayer.label = 1; } catch (e) {}

    try {
        var td = readmeLayer.property("Source Text").value;
        td.fontSize = 18;
        td.applyFill = true;
        td.fillColor = [1, 1, 1];
        readmeLayer.property("Source Text").setValue(td);
    } catch (e) {}

    try {
        readmeLayer.property("Position").setValue([comp.width * 0.06, comp.height * 0.12]);
    } catch (e) {}

    try {
        readmeLayer.moveToBeginning();
    } catch (e) {}

    app.endUndoGroup();

    alert("QC README added to " + comp.name + ".");
})();