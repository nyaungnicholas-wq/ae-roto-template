// Read-only inspection of the currently OPEN project. Touches nothing, does not quit.
(function inspectOpen() {
    var base = new File($.fileName).parent.fsName;
    var log = new File(base + "/inspect.log");
    var out = [];

    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }

    try {
        out.push("project=" + (app.project.file ? app.project.file.name : "(unsaved)"));
        out.push("bpc=" + app.project.bitsPerChannel);

        var c = findComp("SH010_COMP");
        if (c) {
            out.push("--- SH010_COMP (" + c.width + "x" + c.height + ") ---");
            for (var i = 1; i <= c.numLayers; i++) {
                var l = c.layer(i);
                out.push("  " + i + " " + l.name +
                         "  enabled=" + l.enabled +
                         " guide=" + l.guideLayer +
                         " adj=" + l.adjustmentLayer +
                         " mode=" + l.blendingMode);
            }
        } else {
            out.push("SH010_COMP NOT FOUND");
        }

        // README overflow check: compare the text layer's rendered width to the comp.
        var comps = ["SH010_SOURCE", "SH010_ROTO_CORE", "SH010_QC", "SH010_COMP"];
        out.push("--- README fit ---");
        for (var k = 0; k < comps.length; k++) {
            var rc = findComp(comps[k]);
            if (!rc) continue;
            var r = null;
            for (var j = 1; j <= rc.numLayers; j++) {
                if (rc.layer(j).name === "README") { r = rc.layer(j); break; }
            }
            if (!r) { out.push("  " + comps[k] + ": no README"); continue; }
            var td = r.property("Source Text").value;
            var rect = r.sourceRectAtTime(0, false);
            var pos = r.property("Position").value;
            var right = pos[0] + rect.left + rect.width;
            var bottom = pos[1] + rect.top + rect.height;
            out.push("  " + comps[k] + ": size=" + td.fontSize +
                     " box=" + Math.round(rect.width) + "x" + Math.round(rect.height) +
                     " rightEdge=" + Math.round(right) + "/" + rc.width +
                     " bottomEdge=" + Math.round(bottom) + "/" + rc.height +
                     (right > rc.width || bottom > rc.height ? "  <== OVERFLOWS" : "  ok"));
        }

        // Solids folder should be empty; everything belongs in 99_SOLIDS.
        out.push("--- solids ---");
        var stray = 0, moved = 0;
        for (var s = 1; s <= app.project.numItems; s++) {
            var it2 = app.project.item(s);
            if (it2 instanceof FootageItem && it2.mainSource instanceof SolidSource) {
                var pf = it2.parentFolder ? it2.parentFolder.name : "?";
                if (pf === "99_SOLIDS") { moved++; } else { stray++; out.push("  STRAY " + it2.name + " in " + pf); }
            }
        }
        out.push("  in 99_SOLIDS=" + moved + "  stray=" + stray);

        for (var f = 1; f <= app.project.numItems; f++) {
            var fi = app.project.item(f);
            if (fi instanceof FolderItem && fi.name === "Solids") {
                out.push("  root 'Solids' folder still exists, numItems=" + fi.numItems);
            }
        }
    } catch (e) {
        out.push("EXCEPTION line " + e.line + ": " + e.toString());
    }

    log.open("w");
    log.write(out.join("\n") + "\n");
    log.close();
})();
