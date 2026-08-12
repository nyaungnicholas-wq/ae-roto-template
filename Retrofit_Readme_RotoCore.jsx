(function addRotoCoreReadme() {
    if (!(app.project.activeItem instanceof CompItem)) {
        alert("Open the ROTO_CORE comp first, then run this script.");
        return;
    }

    var comp = app.project.activeItem;

    var i, layer, textProp, textValue;
    for (i = 1; i <= comp.numLayers; i++) {
        layer = comp.layer(i);
        if (layer.name === "README") {
            try {
                textProp = layer.property("Source Text");
                if (textProp) {
                    // .value is a TextDocument, not a string - read .text off it.
                    textValue = String(textProp.value.text);
                    if (textValue.indexOf("ROTO CORE - MANUAL STEP") !== -1) {
                        alert("README already present in " + comp.name + ".");
                        return;
                    }
                }
            } catch (e) {}
        }
    }

    app.beginUndoGroup("Add ROTO_CORE README");

    var TEXT = [
        "ROTO CORE - MANUAL STEP   (guide layer, never renders)",
        "",
        "Apply Roto Brush 2 to ROTO_CORE_TORSO by hand.",
        "No Roto Brush effect is scripted in: it is meaningless without",
        "painted strokes, and an empty one is false automation.",
        "",
        "BASELINE (Section 3.9) - starting points, not answers:",
        "   Version .................... 2.0",
        "   Quality .................... Standard while stroking,",
        "                                Best before the final Freeze",
        "   Feather .................... 1.0 px",
        "   Contrast ................... 15",
        "   Shift Edge ................. -3 %",
        "   Reduce Chatter ............. 20 %",
        "   Use Motion Blur ............ OFF",
        "   Decontaminate Edge Colors .. OFF  (enable per shot)",
        "",
        "WORKFLOW:",
        " 1. Double-click ROTO_CORE_TORSO to open the Layer panel.",
        " 2. Roto Brush tool (Alt+W). Ctrl+drag resizes the brush.",
        " 3. Base frame: limbs separated, high contrast, minimum blur,",
        "    middle of the shot. This choice is 60% of the result.",
        " 4. Paint FOREGROUND well inside the subject. Never trace the",
        "    edge - strokes define regions, not edges.",
        " 5. Alt+drag for BACKGROUND strokes. Prefer removing background",
        "    over adding foreground.",
        " 6. Page Down one frame at a time. Never scrub.",
        " 7. If a frame breaks, fix the LAST GOOD frame, not the bad one.",
        " 8. Duplicate this layer per body part; the parts merge with",
        "    Alpha Add in ROTO_MASTER.",
        " 9. Freeze at Full resolution, Quality Best.",
        "10. Bake to 03_BAKED. Freeze is not a deliverable - purging the",
        "    disk cache destroys it."
    ].join("\r");

    var readmeLayer = comp.layers.addText(TEXT);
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

    alert("ROTO_CORE README added to " + comp.name + ".");
})();