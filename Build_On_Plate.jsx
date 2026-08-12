(function buildOnPlate() {
    var scriptFile = new File($.fileName);
    var scriptFolder = scriptFile.parent;
    // Use .fsName, not the Folder object: concatenating a Folder yields a
    // URI-encoded path ("claude%20code"), File.open() then returns false and
    // write() silently no-ops, so every log line disappears without an error.
    var base = scriptFolder.fsName;
    var configFile = new File(base + "/plate.config.json");
    var logFile = new File(base + "/plate.log");
    var templateFile = new File(base + "/Build_Roto_Template.jsx");
    var alerts = [];

    function writeLog(msg) {
        if (!logFile.open("a")) {
            throw new Error("cannot open log file at " + logFile.fsName);
        }
        logFile.write(msg + "\n");
        logFile.close();
    }

    function cfg(src, key) {
        var re = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
        var m = src.match(re);
        if (!m) return "";
        return m[1].replace(/\\\\/g, "\\");
    }

    function fail(msg) {
        writeLog("FAIL: " + msg);
    }

    function isCompItem(item) {
        // constructor.name is not reliable on ExtendScript host objects.
        return item instanceof CompItem;
    }

    function doWork() {
        try {
            if (app.project.file !== null || app.project.numItems > 0) {
                writeLog("SKIP: project not empty");
                return;
            }

            var configText = "";
            if (configFile.exists) {
                configFile.open("r");
                configText = configFile.read();
                configFile.close();
            } else {
                fail("config file not found");
                return;
            }

            var platePath = cfg(configText, "plate");
            var shotName = cfg(configText, "shot");
            var outPath = cfg(configText, "out");

            if (!platePath || !shotName || !outPath) {
                fail("missing config fields");
                return;
            }

            app.newProject();

            var io = new ImportOptions(new File(platePath));
            if (!io.canImportAs(ImportAsType.FOOTAGE)) {
                fail("cannot import as footage");
                return;
            }
            io.importAs = ImportAsType.FOOTAGE;
            var plateItem = app.project.importFile(io);
            if (!plateItem) {
                fail("import returned null");
                return;
            }

            var width = plateItem.width;
            var height = plateItem.height;
            var pixelAspect = plateItem.pixelAspect;
            var frameRate = plateItem.frameRate;
            var duration = plateItem.duration;

            if (!frameRate || frameRate === 0) {
                fail("invalid frame rate");
                return;
            }

            var tmpComp = app.project.items.addComp(
                shotName + "_PLATE_TMP",
                width, height, pixelAspect,
                duration, frameRate
            );
            tmpComp.layers.add(plateItem);
            tmpComp.openInViewer();

            $.global.prompt = function() { return shotName; };
            $.global.alert = function(m) { alerts.push(String(m)); };

            if (!templateFile.exists) {
                fail("template script not found");
                return;
            }
            templateFile.open("r");
            var templateCode = templateFile.read();
            templateFile.close();
            eval(templateCode);

            var sourceComp = null;
            for (var i = 1; i <= app.project.numItems; i++) {
                var item = app.project.item(i);
                if (isCompItem(item) && item.name === shotName + "_SOURCE") {
                    sourceComp = item;
                    break;
                }
            }
            if (!sourceComp) {
                fail("SOURCE comp not found");
                return;
            }

            var plateLayer = sourceComp.layers.add(plateItem);
            plateLayer.name = "PLATE";
            plateLayer.label = 15;
            plateLayer.moveToEnd();

            for (var j = 1; j <= sourceComp.numLayers; j++) {
                var lyr = sourceComp.layer(j);
                if (lyr.name === "SOURCE_PLACEHOLDER") {
                    lyr.enabled = false;
                    break;
                }
            }

            tmpComp.remove();

            app.project.save(new File(outPath));

            var frames = Math.round(duration * frameRate);
            writeLog("OK:");
            writeLog("plate=" + new File(platePath).name);
            writeLog("dims=" + width + "x" + height + " par=" + pixelAspect + " fps=" + frameRate + " dur=" + duration + "s frames=" + frames);
            writeLog("project=" + outPath);
            writeLog("items=" + app.project.numItems);

            var compNames = [
                shotName + "_SOURCE",
                shotName + "_ROTO_CORE",
                shotName + "_ROTO_MASTER",
                shotName + "_QC",
                shotName + "_COMP"
            ];
            for (var k = 0; k < compNames.length; k++) {
                var cname = compNames[k];
                var comp = null;
                for (var i2 = 1; i2 <= app.project.numItems; i2++) {
                    var it = app.project.item(i2);
                    if (isCompItem(it) && it.name === cname) {
                        comp = it;
                        break;
                    }
                }
                if (comp) {
                    var layerNames = [];
                    for (var l = 1; l <= comp.numLayers; l++) {
                        layerNames.push(comp.layer(l).name);
                    }
                    writeLog(cname + ": " + layerNames.join(" | "));
                }
            }
            writeLog("alerts=" + alerts.join(" || "));

        } catch (e) {
            fail("exception line " + e.line + ": " + e.toString());
        }
    }

    doWork();

    try { app.quit(); } catch (e) {}
})();