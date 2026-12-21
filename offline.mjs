import fs from "node:fs";
const read = (f) => fs.readFileSync(f, "utf8");
const entry = read("dist/index.html");
const script = entry.match(/<script [^>]*src="([^"]+)"><\/script>/);
const stylesheet = entry.match(/<link rel="stylesheet" [^>]*href="([^"]+)">/);
const source = read("dist/" + script[1]).replaceAll(
  /<\/script/gi,
  "<\\/script",
);
const css = read("dist/" + stylesheet[1]).replace(
  /url\(["']?[^)]*?\.ttf["']?\)/g,
  "url(data:font/ttf;base64," +
    fs.readFileSync("public/brush.ttf").toString("base64") +
    ")",
);
const credits =
  read("public/OFL.txt") + "\n" + read("node_modules/three/LICENSE");
const glbMap = {};
const modelsDir = "public/models";
if (fs.existsSync(modelsDir)) {
  for (const file of fs.readdirSync(modelsDir)) {
    if (file.endsWith(".glb")) {
      const fullPath = modelsDir + "/" + file;
      // Keep single-file offline HTML nimble; large Draco-compressed 3D assets load from ./models/
      if (fs.statSync(fullPath).size <= 1024 * 1024) {
        glbMap[file.replace(/\.glb$/, "")] = fs
          .readFileSync(fullPath)
          .toString("base64");
      }
    }
  }
}
const glbScript = Object.keys(glbMap).length
  ? "<script>window.__KAGE_GLBS__=" + JSON.stringify(glbMap) + ";</script>"
  : "";
const output = entry
  .replace(script[0], () => glbScript + '<script type="module">' + source + "</script>")
  .replace(stylesheet[0], () => "<style>" + css + "</style>")
  .replace(
    "</body>",
    () =>
      '<template id="licenses">' +
      credits.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
      "</template></body>",
  );
fs.writeFileSync("刃影.html", output);
fs.writeFileSync("dist/THREE-LICENSE.txt", read("node_modules/three/LICENSE"));
