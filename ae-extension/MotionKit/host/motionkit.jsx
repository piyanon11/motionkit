// MotionKit panel host (ExtendScript). Unzips a kit and runs its script.
var MotionKit = {
  build: function (folder) {
    var script = new File(folder.fsName + "/Create Project.jsx");
    if (!script.exists) return "No 'Create Project.jsx' in " + folder.fsName;
    $.evalFile(script);
    return "Done: " + folder.fsName;
  },
  fromFolder: function () {
    var folder = Folder.selectDialog("Choose the unzipped MotionKit AE kit");
    return folder ? MotionKit.build(folder) : "Cancelled";
  },
  fromZip: function () {
    var zip = File.openDialog("Choose the MotionKit AE kit (.zip)", "*.zip");
    if (!zip) return "Cancelled";
    var out = new Folder(zip.parent.fsName + "/" + zip.name.replace(/\.zip$/i, ""));
    out.create();
    var q = function (p) { return '"' + p.replace(/"/g, '\\"') + '"'; };
    // macOS ships unzip; Windows 10+ ships tar, which reads ZIP files.
    var cmd = $.os.indexOf("Windows") >= 0
      ? "tar -xf " + q(zip.fsName) + " -C " + q(out.fsName)
      : "/usr/bin/unzip -o -q " + q(zip.fsName) + " -d " + q(out.fsName);
    system.callSystem(cmd);
    return MotionKit.build(out);
  }
};
