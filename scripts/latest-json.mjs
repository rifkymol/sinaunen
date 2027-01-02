// Writes latest.json, the file that tells installed apps about a new version. Used by the Release workflow.
// node scripts/latest-json.mjs <folder with the .sig files> <version> > latest.json
import { readdirSync, readFileSync } from "node:fs";

const [folder, version] = process.argv.slice(2);
const FILES = {
  "windows-x86_64": "_x64-setup.exe",
  "darwin-x86_64": "_universal.app.tar.gz",
  "darwin-aarch64": "_universal.app.tar.gz",
  "linux-x86_64": "_amd64.AppImage",
  "linux-x86_64-deb": "_amd64.deb",
};

const decode = (text) => Buffer.from(text.trim(), "base64").toString();
// The second line holds the key's number, after the two letters of the method. An update signed with another key would be refused by every app.
const keyOf = (text) => Buffer.from(decode(text).split("\n")[1], "base64").subarray(2, 10).toString("hex");
const ours = keyOf(JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).plugins.updater.pubkey);

const found = readdirSync(folder, { recursive: true }).map(String);
const platforms = Object.fromEntries(Object.entries(FILES).map(([platform, ending]) => {
  const file = `Sinaunen_${version}${ending}`, place = found.find((f) => f.endsWith(`${file}.sig`));
  if (!place) throw new Error(`${file} has no signature.`);
  const signature = readFileSync(`${folder}/${place}`, "utf8").trim();
  if (keyOf(signature) !== ours) throw new Error(`${file} is signed with a key that doesn't fit the one in tauri.conf.json.`);
  return [platform, { signature, url: `https://github.com/rifkymol/sinaunen/releases/download/v${version}/${file}` }];
}));
console.log(JSON.stringify({ version, pub_date: new Date().toISOString(), platforms }, null, 2));
