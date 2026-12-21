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
  read("public/CREDITS.txt") +
  "\n" +
  read("public/OFL.txt") +
  "\n" +
  read("node_modules/three/LICENSE");
const glbMap = {};
const modelsDir = "public/models";
if (fs.existsSync(modelsDir)) {
  for (const file of fs.readdirSync(modelsDir)) {
    if (file.endsWith(".glb") && file!=="hero_void.glb") {
      const fullPath = modelsDir + "/" + file;
      glbMap[file.slice(0, -4)] = fs.readFileSync(fullPath).toString("base64");
    }
  }
}
const embed = (path, type) =>
  "data:" +
  type +
  ";base64," +
  fs.readFileSync("public/" + path).toString("base64");
const draco = {
  js: embed("draco/draco_wasm_wrapper.js", "text/javascript"),
  wasm: embed("draco/draco_decoder.wasm", "application/wasm"),
};
const glbScript =
  "<script>window.__KAGE_GLBS__=" +
  JSON.stringify(glbMap) +
  ";window.__KAGE_DRACO__=" +
  JSON.stringify(draco) +
  ";window.__KAGE_ENV__=" +
  JSON.stringify(embed("hdri/samurai_env.hdr", "application/octet-stream")) +
  ";</script>";
const output = entry
  .replace(
    script[0],
    () => glbScript + '<script type="module">' + source + "</script>",
  )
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
