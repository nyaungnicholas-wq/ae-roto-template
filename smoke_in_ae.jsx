// Headless smoke test: runs Build_Roto_Template.jsx inside REAL After Effects and
// asserts against the real DOM. Proves the host API calls the Node mock cannot.
// Invoked as: AfterFX.exe -r <shortpath>   (writes smoke.log, like the rest of the rig)
(function () {
    var here = new File($.fileName).parent;
    var log = new File(here.fsName + "/smoke.log");
    var fails = [];
    var notes = [];

    function write(txt) {
        log.open("w");
        log.write(txt);
        log.close();
    }

    function check(cond, msg) {
        if (!cond) fails.push(msg);
    }

    try {
        // Refuse to touch a project that has anything in it.
        if (app.project && (app.project.file !== null || app.project.numItems > 0)) {
            write("SKIP: project is not empty; refusing to modify it\n");
            return;
        }
        app.newProject();

        // Give it an active comp with non-square PAR so the inheritance path is exercised.
        var active = app.project.items.addComp("ActivePlate", 2048, 858, 2.0, 7.5, 23.976);
        active.openInViewer();

        // Stub the two blocking UI calls before eval'ing the target.
        $.global.prompt = function () { return "SH010"; };
        $.global.alert = function (m) { notes.push(String(m)); };

        var target = new File(here.fsName + "/Build_Roto_Template.jsx");
        if (!target.exists) { write("FAIL: Build_Roto_Template.jsx not found\n"); return; }
        target.open("r");
        var src = target.read();
        target.close();

        eval(src);

        // ---- assert against the real AE DOM ----
        function findItem(name, ctor) {
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if (it.name === name && (!ctor || it instanceof ctor)) return it;
            }
            return null;
        }

        var rootF = findItem("SH010_ROTO", FolderItem);
        check(rootF !== null, "SH010_ROTO folder missing");

        var names = ["SH010_SOURCE", "SH010_PREP", "SH010_PREP_CLEAN", "SH010_GARBAGE",
                     "SH010_ROTO_CORE", "SH010_ROTO_EDGE", "SH010_PROBLEM",
                     "SH010_ROTO_MASTER", "SH010_QC", "SH010_COMP", "SH010_TRACK"];
        for (var n = 0; n < names.length; n++) {
            var c = findItem(names[n], CompItem);
            check(c !== null, "comp missing: " + names[n]);
            if (c) {
                check(c.pixelAspect > 1.9 && c.pixelAspect < 2.1,
                      names[n] + " pixelAspect not inherited (got " + c.pixelAspect + ")");
                check(c.width === 2048, names[n] + " width not inherited (got " + c.width + ")");
            }
        }

        // Blend modes are the thing most likely to be a wrong enum name.
        var master = findItem("SH010_ROTO_MASTER", CompItem);
        if (master) {
            var order = [];
            for (var L = 1; L <= master.numLayers; L++) order.push(master.layer(L).name);
            check(order.join(",") === "README,GARBAGE_DOWN,PROBLEM_FIX,ROTO_EDGE,ROTO_CORE",
                  "ROTO_MASTER order wrong: " + order.join(","));
            check(master.layer("GARBAGE_DOWN").blendingMode === BlendingMode.STENCIL_ALPHA,
                  "GARBAGE_DOWN not STENCIL_ALPHA");
            check(master.layer("ROTO_EDGE").blendingMode === BlendingMode.ALPHA_ADD,
                  "ROTO_EDGE not ALPHA_ADD");
        }

        // No enabled opaque placeholder may survive in the composite.
        var comp = findItem("SH010_COMP", CompItem);
        if (comp) {
            var bad = /^(LENS|GRAIN|GRADE|FOREGROUND_PARTICLES|LIGHT_WRAP|SHADOW_PASS|GRAPHICS_BEHIND|PARTICLES_BEHIND)$/;
            for (var k = 1; k <= comp.numLayers; k++) {
                var ly = comp.layer(k);
                if (bad.test(ly.name)) check(ly.enabled === false, ly.name + " left enabled");
            }
            check(comp.layer(comp.numLayers).name === "BACKGROUND", "bottom layer is not BACKGROUND");
            // Slider/checkbox/color match names really resolved?
            var mc = comp.layer("MASTER_CONTROLS");
            check(mc && mc.property("ADBE Effect Parade").numProperties === 5,
                  "MASTER_CONTROLS should carry 5 expression controls");
        }

        // README text: the TextDocument round-trip is the easiest thing to get
        // wrong, and \n instead of \r silently collapses the block to one line.
        var core = findItem("SH010_ROTO_CORE", CompItem);
        if (core) {
            var rl = core.layer("README");
            check(rl !== null, "ROTO_CORE README missing");
            if (rl) {
                var rd = rl.property("Source Text").value;
                check(rd.text.split("\r").length >= 10,
                      "README did not survive as a multi-line block (" + rd.text.split("\r").length + " lines)");
                // Not exactly 18: addReadme shrinks to fit the comp, so a short
                // comp legitimately lands lower. Only the bounds check below is
                // authoritative about whether it fits.
                check(rd.fontSize >= 9 && rd.fontSize <= 18,
                      "README fontSize out of range (got " + rd.fontSize + ")");
                check(rd.text.indexOf("[INSERT") === -1, "README contains an unfilled placeholder");
                check(rl.guideLayer === true, "README is not a guide layer");
            }
        }

        // README must FIT its comp. Only a real AE run can measure this, and the
        // first build shipped a 1880px-wide line inside a 1080px comp.
        var fitComps = ["SH010_SOURCE", "SH010_PREP", "SH010_ROTO_CORE", "SH010_QC", "SH010_COMP"];
        for (var fc = 0; fc < fitComps.length; fc++) {
            var fcomp = findItem(fitComps[fc], CompItem);
            if (!fcomp) continue;
            var fr = null;
            for (var fl = 1; fl <= fcomp.numLayers; fl++) {
                if (fcomp.layer(fl).name === "README") { fr = fcomp.layer(fl); break; }
            }
            if (!fr) continue;
            var frect = fr.sourceRectAtTime(0, false);
            var fpos = fr.property("Position").value;
            check(fpos[0] + frect.left + frect.width <= fcomp.width,
                  fitComps[fc] + " README overflows width (" +
                  Math.round(fpos[0] + frect.left + frect.width) + " > " + fcomp.width + ")");
            check(fpos[1] + frect.top + frect.height <= fcomp.height,
                  fitComps[fc] + " README overflows height");
        }

        // Every solid must have been relocated out of AE's auto "Solids" folder.
        for (var s = 1; s <= app.project.numItems; s++) {
            var itm = app.project.item(s);
            if (itm instanceof FootageItem && itm.mainSource instanceof SolidSource) {
                check(itm.parentFolder && itm.parentFolder.name === "99_SOLIDS",
                      "solid " + itm.name + " in " + (itm.parentFolder ? itm.parentFolder.name : "?"));
            }
        }

        // Idempotency in the real DOM.
        eval(src);
        var rootCount = 0;
        for (var r = 1; r <= app.project.numItems; r++) {
            if (app.project.item(r).name === "SH010_ROTO") rootCount++;
        }
        check(rootCount === 1, "second run duplicated the root folder (" + rootCount + ")");

        // ---- retrofit scripts, against a comp that was NOT built from the template ----
        var retroComp = app.project.items.addComp("LEGACY_ROTO", 1920, 1080, 1.0, 4, 25);
        retroComp.layers.addSolid([0.2, 0.2, 0.2], "EXISTING_PLATE", 1920, 1080, 1.0);
        retroComp.openInViewer();

        function runRetrofit(fileName) {
            var f = new File(here.fsName + "/" + fileName);
            if (!f.exists) { fails.push("missing " + fileName); return; }
            f.open("r");
            var s = f.read();
            f.close();
            eval(s);
        }

        runRetrofit("Retrofit_Readme_RotoCore.jsx");
        var got = 0, j;
        for (j = 1; j <= retroComp.numLayers; j++) {
            if (retroComp.layer(j).name === "README") got++;
        }
        check(got === 1, "retrofit added " + got + " READMEs, expected 1");
        if (got === 1) {
            var rr = retroComp.layer("README");
            check(rr.index === 1, "retrofit README not moved to the top (index " + rr.index + ")");
            check(rr.guideLayer === true, "retrofit README is not a guide layer");
            var rrd = rr.property("Source Text").value;
            check(rrd.text.indexOf("ROTO CORE - MANUAL STEP") !== -1, "retrofit README text wrong");
            check(rrd.text.split("\r").length >= 10, "retrofit README collapsed to one line");
            check(rrd.fontSize === 18, "retrofit README fontSize not applied (" + rrd.fontSize + ")");
        }
        // Second run must be a no-op.
        runRetrofit("Retrofit_Readme_RotoCore.jsx");
        got = 0;
        for (j = 1; j <= retroComp.numLayers; j++) {
            if (retroComp.layer(j).name === "README") got++;
        }
        check(got === 1, "retrofit is not idempotent: " + got + " READMEs after two runs");
        check(retroComp.layer("EXISTING_PLATE") !== null, "retrofit disturbed the existing layer");

        // And the QC one, on its own comp.
        var qcComp = app.project.items.addComp("LEGACY_QC", 1920, 1080, 1.0, 4, 25);
        qcComp.openInViewer();
        runRetrofit("Retrofit_Readme_QC.jsx");
        runRetrofit("Retrofit_Readme_QC.jsx");
        got = 0;
        for (j = 1; j <= qcComp.numLayers; j++) {
            if (qcComp.layer(j).name === "README") got++;
        }
        check(got === 1, "QC retrofit not idempotent: " + got + " READMEs after two runs");
        if (got === 1) {
            check(qcComp.layer("README").property("Source Text").value.text.indexOf("QC - MANUAL STEP") !== -1,
                  "QC retrofit text wrong");
        }

        if (fails.length === 0) {
            write("OK: real-AE smoke passed (" + app.project.numItems + " items)\nalerts: " + notes.join(" | ") + "\n");
        } else {
            write("FAIL:\n  " + fails.join("\n  ") + "\n");
        }
    } catch (e) {
        write("FAIL: exception line " + e.line + ": " + e.toString() + "\n");
    }

    // Quit cleanly. Force-killing AfterFX.exe instead leaves an unclean-shutdown
    // flag, and every later `AfterFX.exe -r` is then blocked by a modal at launch
    // -- which looks exactly like the script hanging.
    try {
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e) {}
    try {
        app.quit();
    } catch (e) {}
})();
