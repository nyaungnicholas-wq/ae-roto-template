(function buildMochaStyleRotoTemplate(thisObj) {
    if (!(app.project instanceof Project)) {
        alert("Open an After Effects project first.");
        return;
    }

    app.beginUndoGroup("Build Mocha-style Roto Brush 2 Template");

    function sanitize(s) {
        return String(s).replace(/[^A-Za-z0-9_\-]/g, "_");
    }

    function getOrCreateFolder(parentFolder, folderName) {
        for (var i = 1; i <= parentFolder.numItems; i++) {
            var item = parentFolder.item(i);
            if (item instanceof FolderItem && item.name === folderName) {
                return item;
            }
        }
        return parentFolder.folders.addFolder(folderName);
    }

    function getOrCreateComp(folder, compName, width, height, pixelAspect, duration, frameRate) {
        for (var i = 1; i <= app.project.items.length; i++) {
            var item = app.project.item(i);
            if (item instanceof CompItem && item.name === compName) {
                try {
                    item.parentFolder = folder;
                } catch (e) {}
                return item;
            }
        }

        var comp = app.project.items.addComp(
            compName,
            width,
            height,
            pixelAspect,
            duration,
            frameRate
        );

        try {
            comp.parentFolder = folder;
        } catch (e) {}

        return comp;
    }

    function safeLabel(target, labelIndex) {
        try {
            target.label = labelIndex;
        } catch (e) {}
    }

    function addSolid(comp, name, rgb, labelIndex) {
        var layer = comp.layers.addSolid(
            rgb,
            name,
            comp.width,
            comp.height,
            comp.pixelAspect
        );

        safeLabel(layer, labelIndex);
        return layer;
    }

    function addAdjustment(comp, name, labelIndex) {
        var layer = comp.layers.addSolid(
            [1, 1, 1],
            name,
            comp.width,
            comp.height,
            comp.pixelAspect
        );

        try {
            layer.adjustmentLayer = true;
        } catch (e) {}

        safeLabel(layer, labelIndex);
        return layer;
    }

    function addTextNote(comp, noteText, labelIndex) {
        var layer = comp.layers.addText(noteText);
        layer.name = "README";

        safeLabel(layer, labelIndex);

        try {
            layer.guideLayer = true;
        } catch (e) {}

        return layer;
    }

    function addCompLayer(comp, sourceComp, name, labelIndex) {
        var layer = comp.layers.add(sourceComp);
        layer.name = name;

        safeLabel(layer, labelIndex);
        return layer;
    }

    function addCheckerboard(comp, name, labelIndex) {
        var layer = addSolid(comp, name, [0.5, 0.5, 0.5], labelIndex);

        try {
            var fx = layer.property("ADBE Effect Parade");
            fx.addProperty("ADBE Checkerboard");
        } catch (e) {
        }

        return layer;
    }

    function addController(comp, name, labelIndex) {
        var nullLayer = comp.layers.addNull();
        nullLayer.name = name;

        safeLabel(nullLayer, labelIndex);

        var fx = nullLayer.property("ADBE Effect Parade");

        function addControl(matchName, controlName) {
            try {
                var control = fx.addProperty(matchName);
                control.name = controlName;
            } catch (e) {}
        }

        addControl("ADBE Slider Control", "RB Feather");
        addControl("ADBE Slider Control", "RB Shift Edge");
        addControl("ADBE Slider Control", "RB Reduce Chatter");
        addControl("ADBE Slider Control", "RB Decontaminate");
        addControl("ADBE Checkbox Control", "RB Motion Blur");
        addControl("ADBE Color Control", "Edge Spill Color");

        return nullLayer;
    }

    function orderTopToBottom(comp, layersTopToBottom) {
        for (var i = layersTopToBottom.length - 1; i >= 0; i--) {
            try {
                layersTopToBottom[i].moveToBeginning();
            } catch (e) {}
        }
    }

    var activeComp = null;

    if (app.project.activeItem instanceof CompItem) {
        activeComp = app.project.activeItem;
    }

    var width = activeComp ? activeComp.width : 1920;
    var height = activeComp ? activeComp.height : 1080;
    var duration = activeComp ? activeComp.duration : 5.0;
    var frameRate = activeComp ? activeComp.frameRate : 24.0;
    var defaultName = activeComp ? activeComp.name : "SHOT010";

    var shotInput = prompt("Shot name:", defaultName);

    if (!shotInput) {
        app.endUndoGroup();
        return;
    }

    var shot = sanitize(shotInput.toUpperCase());

    var root = getOrCreateFolder(app.project.rootFolder, "ROTO_TEMPLATE_" + shot);

    var fSource = getOrCreateFolder(root, "00_SOURCE");
    var fPrep = getOrCreateFolder(root, "01_PREP");
    var fRoto = getOrCreateFolder(root, "02_ROTO_PASS");
    var fQC = getOrCreateFolder(root, "03_MATTE_QC");
    var fComp = getOrCreateFolder(root, "04_COMPOSITE");

    var cSource = getOrCreateComp(fSource, shot + "_SOURCE", width, height, 1.0, duration, frameRate);
    var cPrep = getOrCreateComp(fPrep, shot + "_PREP", width, height, 1.0, duration, frameRate);
    var cGarbage = getOrCreateComp(fRoto, shot + "_GARBAGE", width, height, 1.0, duration, frameRate);
    var cCore = getOrCreateComp(fRoto, shot + "_ROTO_CORE", width, height, 1.0, duration, frameRate);
    var cEdge = getOrCreateComp(fRoto, shot + "_ROTO_EDGE", width, height, 1.0, duration, frameRate);
    var cProblem = getOrCreateComp(fRoto, shot + "_PROBLEM_FIX", width, height, 1.0, duration, frameRate);
    var cQC = getOrCreateComp(fQC, shot + "_QC", width, height, 1.0, duration, frameRate);
    var cComp = getOrCreateComp(fComp, shot + "_COMP", width, height, 1.0, duration, frameRate);

    var sourceNote = addTextNote(cSource, "Import source footage here. Replace this note with the plate.", 3);
    var sourcePlaceholder = addSolid(cSource, "SOURCE_PLACEHOLDER", [0.08, 0.08, 0.08], 5);
    orderTopToBottom(cSource, [sourceNote, sourcePlaceholder]);

    var prepNote = addTextNote(cPrep, "Prep plate: denoise, frame rate, stabilization, lens correction, contrast for segmentation.", 3);
    var prepSource = addCompLayer(cPrep, cSource, "SOURCE", 5);
    orderTopToBottom(cPrep, [prepNote, prepSource]);

    var garbageNote = addTextNote(cGarbage, "Rough masks only. Remove background quickly. Do not refine edges here.", 3);
    var garbageMatte = addSolid(cGarbage, "GARBAGE_MATTE", [1, 0, 0], 1);
    var garbagePlate = addCompLayer(cGarbage, cPrep, "PREP", 5);
    orderTopToBottom(cGarbage, [garbageNote, garbageMatte, garbagePlate]);

    var coreNote = addTextNote(cCore, "Apply Roto Brush 2 to FOOTAGE_FOR_ROTO. Propagate in small ranges, freeze, then QC.", 3);
    var coreFootage = addCompLayer(cCore, cPrep, "FOOTAGE_FOR_ROTO", 5);
    orderTopToBottom(cCore, [coreNote, coreFootage]);

    var edgeNote = addTextNote(cEdge, "Refine edge pass: hair, motion blur, feather, reduce chatter.", 3);
    var edgeSolid = addSolid(cEdge, "EDGE_REFINE", [0, 1, 1], 4);
    var edgeCore = addCompLayer(cEdge, cCore, "CORE_ROTO", 4);
    orderTopToBottom(cEdge, [edgeNote, edgeSolid, edgeCore]);

    var problemNote = addTextNote(cProblem, "Fix difficult frames only: occlusion, limbs, fast motion, fine detail.", 3);
    var problemSolid = addSolid(cProblem, "PROBLEM_MATTE", [1, 0.5, 0], 1);
    var problemCore = addCompLayer(cProblem, cCore, "CORE_ROTO", 4);
    orderTopToBottom(cProblem, [problemNote, problemSolid, problemCore]);

    var qcNote = addTextNote(cQC, "QC: alpha, edge chatter, motion blur, fringe, black/white contamination.", 3);
    var qcEdge = addCompLayer(cQC, cEdge, "EDGE_REFINE", 4);
    var qcCore = addCompLayer(cQC, cCore, "CORE_ROTO", 4);
    var qcChecker = addCheckerboard(cQC, "CHECKERBOARD", 0);
    orderTopToBottom(cQC, [qcNote, qcEdge, qcCore, qcChecker]);

    var compNote = addTextNote(cComp, "Mocha-style Roto Brush 2 pipeline. Use MASTER_CONTROLS for future expression pickwhips.", 3);
    var controller = addController(cComp, "MASTER_CONTROLS", 6);
    var lens = addAdjustment(cComp, "LENS", 3);
    var grain = addAdjustment(cComp, "GRAIN_MATCH", 3);
    var grade = addAdjustment(cComp, "GRADE", 3);
    var lightWrap = addAdjustment(cComp, "LIGHT_WRAP", 6);
    var foregroundParticles = addSolid(cComp, "FOREGROUND_PARTICLES", [0, 0, 0], 2);
    var problem = addCompLayer(cComp, cProblem, "PROBLEM_FIX", 1);
    var edge = addCompLayer(cComp, cEdge, "EDGE_REFINE", 4);
    var core = addCompLayer(cComp, cCore, "ROTO_SUBJECT_CORE", 4);
    var graphicsBehind = addSolid(cComp, "GRAPHICS_BEHIND", [0, 0, 0], 2);
    var particlesBehind = addSolid(cComp, "PARTICLES_BEHIND", [0, 0, 0], 2);
    var checker = addCheckerboard(cComp, "CHECKERBOARD_QC", 0);
    var background = addSolid(cComp, "BACKGROUND", [0.05, 0.05, 0.05], 5);

    orderTopToBottom(cComp, [
        controller, compNote, lens, grain, grade, lightWrap,
        foregroundParticles, problem, edge, core,
        graphicsBehind, particlesBehind, checker, background
    ]);

    try {
        cComp.openInViewer();
    } catch (e) {}

    app.endUndoGroup();

    alert("Roto template built for " + shot + ".");
})(this);
