(function buildRotoTemplate(thisObj) {
    if (!(app.project instanceof Project)) {
        alert("No project open.");
        return;
    }

    var defaultWidth = 1920;
    var defaultHeight = 1080;
    var defaultPixelAspect = 1.0;
    var defaultDuration = 5.0;
    var defaultFrameRate = 24.0;
    var defaultName = "SHOT010";

    var activeItem = app.project.activeItem;
    if (activeItem instanceof CompItem) {
        defaultWidth = activeItem.width;
        defaultHeight = activeItem.height;
        defaultPixelAspect = activeItem.pixelAspect;
        defaultDuration = activeItem.duration;
        defaultFrameRate = activeItem.frameRate;
        defaultName = activeItem.name;
    }

    var shotName = prompt("Shot name:", defaultName);
    if (!shotName) {
        return;
    }

    shotName = shotName.toUpperCase().replace(/[^A-Z0-9_-]/g, "_");

    if (app.project.bitsPerChannel > 8) {
        alert("Warning: Project is " + app.project.bitsPerChannel + " bpc. Roto Brush should be worked at 8 bpc.");
    }

    app.beginUndoGroup("Build Roto Template");

    var rootFolderName = shotName + "_ROTO";

    // A Collection has no .item() method - it is 1-based bracket access only.
    // Folders are walked with FolderItem.numItems / FolderItem.item(i), and new
    // items are always made on app.project.items then reparented.
    function getOrCreateFolder(parent, name) {
        var i, item, folder;
        for (i = 1; i <= parent.numItems; i++) {
            item = parent.item(i);
            if (item instanceof FolderItem && item.name === name) {
                return item;
            }
        }
        try {
            folder = app.project.items.addFolder(name);
            try {
                folder.parentFolder = parent;
            } catch (e) {}
            return folder;
        } catch (e) {
            return null;
        }
    }

    var rootFolder = getOrCreateFolder(app.project.rootFolder, rootFolderName);
    if (!rootFolder) {
        app.endUndoGroup();
        return;
    }

    var footageFolder = getOrCreateFolder(rootFolder, "00_FOOTAGE");
    var compsFolder = getOrCreateFolder(rootFolder, "01_COMPS");
    var trackFolder = getOrCreateFolder(rootFolder, "02_TRACK");
    var bakedFolder = getOrCreateFolder(rootFolder, "03_BAKED");
    var solidsFolder = getOrCreateFolder(rootFolder, "99_SOLIDS");

    if (footageFolder) {
        getOrCreateFolder(footageFolder, "PLATES");
        getOrCreateFolder(footageFolder, "REFERENCE");
        getOrCreateFolder(footageFolder, "ELEMENTS");
    }

    function getOrCreateComp(folder, name, width, height, pixelAspect, duration, frameRate) {
        var i, item, comp;
        // Scoped to this folder's direct children only, so a same-named comp
        // belonging to another shot is never found and never reparented.
        for (i = 1; i <= folder.numItems; i++) {
            item = folder.item(i);
            if (item instanceof CompItem && item.name === name) {
                return item;
            }
        }
        try {
            comp = app.project.items.addComp(name, width, height, pixelAspect, duration, frameRate);
            if (comp) {
                try {
                    comp.parentFolder = folder;
                } catch (e) {}
            }
            return comp;
        } catch (e) {
            return null;
        }
    }

    var compWidth = defaultWidth;
    var compHeight = defaultHeight;
    var compPixelAspect = defaultPixelAspect;
    var compDuration = defaultDuration;
    var compFrameRate = defaultFrameRate;

    var cSource = getOrCreateComp(compsFolder, shotName + "_SOURCE", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cPrep = getOrCreateComp(compsFolder, shotName + "_PREP", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cPrepClean = getOrCreateComp(compsFolder, shotName + "_PREP_CLEAN", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cGarbage = getOrCreateComp(compsFolder, shotName + "_GARBAGE", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cRotoCore = getOrCreateComp(compsFolder, shotName + "_ROTO_CORE", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cRotoEdge = getOrCreateComp(compsFolder, shotName + "_ROTO_EDGE", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cProblem = getOrCreateComp(compsFolder, shotName + "_PROBLEM", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cRotoMaster = getOrCreateComp(compsFolder, shotName + "_ROTO_MASTER", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cQC = getOrCreateComp(compsFolder, shotName + "_QC", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cComp = getOrCreateComp(compsFolder, shotName + "_COMP", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);
    var cTrack = getOrCreateComp(trackFolder, shotName + "_TRACK", compWidth, compHeight, compPixelAspect, compDuration, compFrameRate);

    // AE text layers break lines on \r, not \n. Font size and anchor are set
    // explicitly so a long instruction block stays legible and on-screen; both
    // are stable, deterministic properties (no UI dropdowns involved).
    function addReadme(comp, text) {
        var layer, td, size, rect, maxW, maxH, scale;
        try {
            layer = comp.layers.addText(text);
            layer.name = "README";
            try { layer.guideLayer = true; } catch (e) {}
            try { layer.label = 1; } catch (e) {}
            try {
                size = text.split("\r").length > 6 ? 18 : 32;
                td = layer.property("Source Text").value;
                td.fontSize = size;
                td.applyFill = true;
                td.fillColor = [1, 1, 1];
                layer.property("Source Text").setValue(td);
                // Line COUNT is the wrong thing to size by: a short README is one
                // long line, and at 32pt it is ~1880px wide, which runs off a
                // 1080-wide comp. Measure with AE's own metrics and shrink to fit.
                maxW = comp.width * 0.88;
                maxH = comp.height * 0.76;
                rect = layer.sourceRectAtTime(0, false);
                if (rect.width > maxW || rect.height > maxH) {
                    scale = Math.min(maxW / rect.width, maxH / rect.height);
                    td = layer.property("Source Text").value;
                    td.fontSize = Math.max(9, Math.floor(size * scale));
                    layer.property("Source Text").setValue(td);
                }
            } catch (e) {}
            try {
                layer.property("Position").setValue([comp.width * 0.06, comp.height * 0.12]);
            } catch (e) {}
            return layer;
        } catch (e) {
            return null;
        }
    }

    function moveToTop(comp, layers) {
        var i;
        for (i = layers.length - 1; i >= 0; i--) {
            try {
                if (layers[i]) layers[i].moveToBeginning();
            } catch (e) {}
        }
    }

    // AE backs null layers with a solid footage item too, so they need relocating
    // as well or they are left behind in the automatic "Solids" folder.
    function addNullToSolids(comp, name, labelIndex) {
        var layer;
        try {
            layer = comp.layers.addNull();
        } catch (e) {
            return null;
        }
        try { layer.name = name; } catch (e) {}
        try {
            if (layer.source) {
                layer.source.parentFolder = solidsFolder;
            }
        } catch (e) {}
        try { layer.label = labelIndex; } catch (e) {}
        return layer;
    }

    function addSolidToSolids(comp, color, name, labelIndex) {
        var layer;
        try {
            layer = comp.layers.addSolid(color, name, compWidth, compHeight, compPixelAspect);
            try {
                if (layer.source) {
                    layer.source.parentFolder = solidsFolder;
                }
            } catch (e) {}
            try { layer.label = labelIndex; } catch (e) {}
            return layer;
        } catch (e) {
            return null;
        }
    }

    function addAdjustmentLayerToSolids(comp, name, labelIndex) {
        var layer;
        try {
            layer = comp.layers.addSolid([0,0,0], name, compWidth, compHeight, compPixelAspect);
            try { layer.adjustmentLayer = true; } catch (e) {}
            try {
                if (layer.source) {
                    layer.source.parentFolder = solidsFolder;
                }
            } catch (e) {}
            try { layer.label = labelIndex; } catch (e) {}
            return layer;
        } catch (e) {
            return null;
        }
    }

    var layers = [];

    if (cSource) {
        layers = [];
        layers.push(addReadme(cSource, "Import the plate here. SOURCE_PLACEHOLDER is a guide layer and never renders."));
        var sp = addSolidToSolids(cSource, [0.08, 0.08, 0.08], "SOURCE_PLACEHOLDER", 15);
        if (sp) {
            try { sp.guideLayer = true; } catch (e) {}
            layers.push(sp);
        }
        moveToTop(cSource, layers);
    }

    if (cPrep) {
        layers = [];
        layers.push(addReadme(cPrep, "PREP feeds ROTO ONLY. Denoise, rolling-shutter, contrast lift for segmentation, flat mid-grey background fill. Never used in the composite."));
        if (cSource) {
            var l = cPrep.layers.add(cSource);
            try { l.label = 15; } catch (e) {}
            l.name = "SOURCE";
            layers.push(l);
        }
        moveToTop(cPrep, layers);
    }

    if (cPrepClean) {
        layers = [];
        layers.push(addReadme(cPrepClean, "PREP_CLEAN feeds the COMPOSITE. Denoise and rolling-shutter only. No contrast abuse."));
        if (cSource) {
            var l = cPrepClean.layers.add(cSource);
            try { l.label = 15; } catch (e) {}
            l.name = "SOURCE";
            layers.push(l);
        }
        moveToTop(cPrepClean, layers);
    }

    if (cGarbage) {
        layers = [];
        layers.push(addReadme(cGarbage, "Draw rough tracked masks on GARBAGE_SHAPE. Stay 40px clear of the silhouette."));
        layers.push(addSolidToSolids(cGarbage, [1, 1, 1], "GARBAGE_SHAPE", 11));
        moveToTop(cGarbage, layers);
    }

    if (cRotoCore) {
        layers = [];
        layers.push(addReadme(cRotoCore, [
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
        ].join("\r")));
        if (cPrep) {
            var l = cRotoCore.layers.add(cPrep);
            try { l.label = 9; } catch (e) {}
            l.name = "ROTO_CORE_TORSO";
            layers.push(l);
        }
        moveToTop(cRotoCore, layers);
    }

    if (cRotoEdge) {
        layers = [];
        layers.push(addReadme(cRotoEdge, "Edge tier: hair, motion blur, soft cloth. Never choke this tier."));
        if (cPrep) {
            var l = cRotoEdge.layers.add(cPrep);
            try { l.label = 8; } catch (e) {}
            l.name = "ROTO_EDGE_BODY";
            layers.push(l);
        }
        moveToTop(cRotoEdge, layers);
    }

    if (cProblem) {
        layers = [];
        layers.push(addReadme(cProblem, "Per-frame-range fixes only: occlusion, held props, straight edges. Enable only on the frames that need it."));
        if (cPrep) {
            var l = cProblem.layers.add(cPrep);
            try { l.label = 4; } catch (e) {}
            l.name = "PROBLEM_FIX_001";
            try { l.enabled = false; } catch (e) {}
            layers.push(l);
        }
        moveToTop(cProblem, layers);
    }

    if (cRotoMaster) {
        layers = [];
        layers.push(addReadme(cRotoMaster, "Four-tier merge. GARBAGE stencils, EDGE and PROBLEM alpha-add onto CORE."));
        if (cGarbage) {
            var l1 = cRotoMaster.layers.add(cGarbage);
            try { l1.label = 11; } catch (e) {}
            l1.name = "GARBAGE_DOWN";
            try { l1.blendingMode = BlendingMode.STENCIL_ALPHA; } catch (e) {}
            layers.push(l1);
        }
        if (cProblem) {
            var l2 = cRotoMaster.layers.add(cProblem);
            try { l2.label = 4; } catch (e) {}
            l2.name = "PROBLEM_FIX";
            try { l2.blendingMode = BlendingMode.ALPHA_ADD; } catch (e) {}
            try { l2.enabled = false; } catch (e) {}
            layers.push(l2);
        }
        if (cRotoEdge) {
            var l3 = cRotoMaster.layers.add(cRotoEdge);
            try { l3.label = 8; } catch (e) {}
            l3.name = "ROTO_EDGE";
            try { l3.blendingMode = BlendingMode.ALPHA_ADD; } catch (e) {}
            layers.push(l3);
        }
        if (cRotoCore) {
            var l4 = cRotoMaster.layers.add(cRotoCore);
            try { l4.label = 9; } catch (e) {}
            l4.name = "ROTO_CORE";
            try { l4.blendingMode = BlendingMode.NORMAL; } catch (e) {}
            layers.push(l4);
        }
        moveToTop(cRotoMaster, layers);
    }

    if (cQC) {
        layers = [];
        layers.push(addReadme(cQC, [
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
        ].join("\r")));
        if (cRotoMaster) {
            var l1 = cQC.layers.add(cRotoMaster);
            try { l1.label = 1; } catch (e) {}
            l1.name = "QC_DIFF_ROTO";
            try { l1.blendingMode = BlendingMode.DIFFERENCE; } catch (e) {}
            try { l1.enabled = false; } catch (e) {}
            layers.push(l1);
        }
        if (cRotoMaster) {
            var l2 = cQC.layers.add(cRotoMaster);
            try { l2.label = 1; } catch (e) {}
            l2.name = "QC_MATTE";
            try { l2.enabled = true; } catch (e) {}
            layers.push(l2);
        }
        var bgRed = addSolidToSolids(cQC, [1, 0, 0], "QC_BG_RED", 1);
        if (bgRed) { try { bgRed.enabled = false; } catch (e) {} }
        layers.push(bgRed);
        var bgWhite = addSolidToSolids(cQC, [1, 1, 1], "QC_BG_WHITE", 1);
        if (bgWhite) { try { bgWhite.enabled = false; } catch (e) {} }
        layers.push(bgWhite);
        var bgBlack = addSolidToSolids(cQC, [0, 0, 0], "QC_BG_BLACK", 1);
        if (bgBlack) { try { bgBlack.enabled = false; } catch (e) {} }
        layers.push(bgBlack);
        var bgGrey = addSolidToSolids(cQC, [0.5, 0.5, 0.5], "QC_BG_GREY50", 1);
        if (bgGrey) { try { bgGrey.enabled = true; } catch (e) {} }
        layers.push(bgGrey);
        if (cSource) {
            var l3 = cQC.layers.add(cSource);
            try { l3.label = 1; } catch (e) {}
            l3.name = "QC_DIFF_SOURCE";
            try { l3.enabled = false; } catch (e) {}
            layers.push(l3);
        }
        moveToTop(cQC, layers);
    }

    if (cTrack) {
        layers = [];
        layers.push(addReadme(cTrack, "Track a stable feature to TRK_NULL_A, then parent garbage-matte layers to it."));
        var nullLayer = addNullToSolids(cTrack, "TRK_NULL_A", 2);
        if (nullLayer) {
            layers.push(nullLayer);
        }
        moveToTop(cTrack, layers);
    }

    if (cComp) {
        layers = [];
        layers.push(addReadme(cComp, "Composite. Enable placeholders as you populate them. ROTO_SUBJECT should be relinked to the baked sequence in 03_BAKED once approved."));

        var mc = addNullToSolids(cComp, "MASTER_CONTROLS", 2);
        try {
            var effects = mc.property("ADBE Effect Parade");
            var ec1 = effects.addProperty("ADBE Slider Control");
            try { ec1.name = "Edge Choke"; } catch (e) {}
            var ec2 = effects.addProperty("ADBE Slider Control");
            try { ec2.name = "Light Wrap Amount"; } catch (e) {}
            var ec3 = effects.addProperty("ADBE Slider Control");
            try { ec3.name = "Grain Amount"; } catch (e) {}
            var ec4 = effects.addProperty("ADBE Checkbox Control");
            try { ec4.name = "Show QC Background"; } catch (e) {}
            var ec5 = effects.addProperty("ADBE Color Control");
            try { ec5.name = "Atmosphere Color"; } catch (e) {}
            layers.push(mc);
        } catch (e) {}

        var adj1 = addAdjustmentLayerToSolids(cComp, "LENS", 10);
        if (adj1) { try { adj1.enabled = false; } catch (e) {} }
        layers.push(adj1);

        var adj2 = addAdjustmentLayerToSolids(cComp, "GRAIN", 10);
        if (adj2) { try { adj2.enabled = false; } catch (e) {} }
        layers.push(adj2);

        var adj3 = addAdjustmentLayerToSolids(cComp, "GRADE", 10);
        if (adj3) { try { adj3.enabled = false; } catch (e) {} }
        layers.push(adj3);

        var fp = addSolidToSolids(cComp, [0,0,0], "FOREGROUND_PARTICLES", 10);
        if (fp) {
            try { fp.enabled = false; } catch (e) {}
            try { fp.blendingMode = BlendingMode.SCREEN; } catch (e) {}
        }
        layers.push(fp);

        var lw = addSolidToSolids(cComp, [0,0,0], "LIGHT_WRAP", 10);
        if (lw) {
            try { lw.enabled = false; } catch (e) {}
            try { lw.blendingMode = BlendingMode.SCREEN; } catch (e) {}
        }
        layers.push(lw);

        if (cRotoMaster) {
            var rs = cComp.layers.add(cRotoMaster);
            try { rs.label = 9; } catch (e) {}
            rs.name = "ROTO_SUBJECT";
            try { rs.enabled = true; } catch (e) {}
            layers.push(rs);
        }

        if (cRotoMaster) {
            var sp = cComp.layers.add(cRotoMaster);
            try { sp.label = 10; } catch (e) {}
            sp.name = "SHADOW_PASS";
            try { sp.enabled = false; } catch (e) {}
            try { sp.blendingMode = BlendingMode.MULTIPLY; } catch (e) {}
            layers.push(sp);
        }

        var gb = addSolidToSolids(cComp, [0,0,0], "GRAPHICS_BEHIND", 10);
        if (gb) { try { gb.enabled = false; } catch (e) {} }
        layers.push(gb);

        var pb = addSolidToSolids(cComp, [0,0,0], "PARTICLES_BEHIND", 10);
        if (pb) {
            try { pb.enabled = false; } catch (e) {}
            try { pb.blendingMode = BlendingMode.SCREEN; } catch (e) {}
        }
        layers.push(pb);

        var bg = addSolidToSolids(cComp, [0.05, 0.05, 0.05], "BACKGROUND", 15);
        if (bg) { try { bg.enabled = true; } catch (e) {} }
        layers.push(bg);

        moveToTop(cComp, layers);
    }

    try {
        if (cComp) {
            cComp.openInViewer();
        }
    } catch (e) {}

    app.endUndoGroup();

    alert("Roto template built for " + shotName + ".\n\nNext steps:\n1. Import plate into " + shotName + "_SOURCE (replace SOURCE_PLACEHOLDER).\n2. Prep in " + shotName + "_PREP (denoise, rolling-shutter, contrast lift) and " + shotName + "_PREP_CLEAN (denoise only).\n3. Draw garbage mattes in " + shotName + "_GARBAGE.\n4. Roto Brush 2 on ROTO_CORE_TORSO in " + shotName + "_ROTO_CORE (duplicate per body part).\n5. Edge tier in " + shotName + "_ROTO_EDGE.\n6. Problem fixes in " + shotName + "_PROBLEM.\n7. Check " + shotName + "_ROTO_MASTER merge.\n8. QC in " + shotName + "_QC (difference, hole/leak finders).\n9. Bake approved mattes to 03_BAKED.\n10. Composite in " + shotName + "_COMP (relink ROTO_SUBJECT to baked sequence).");

})(this);