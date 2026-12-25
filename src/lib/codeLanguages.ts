import { LanguageDescription, LanguageSupport, StreamLanguage, type StreamParser } from "@codemirror/language";

const define = (name: string, alias: string[], load: () => Promise<LanguageSupport>) =>
  LanguageDescription.of({ name, alias, load });

const simple = async (parser: Promise<StreamParser<unknown>>) => new LanguageSupport(StreamLanguage.define(await parser));

const js = (config: { jsx?: boolean; typescript?: boolean }) => () =>
  import("@codemirror/lang-javascript").then((m) => m.javascript(config));

export const codeLanguages = [
  define("JavaScript", ["js", "mjs", "cjs", "node"], js({})),
  define("JSX", ["jsx"], js({ jsx: true })),
  define("TypeScript", ["ts", "mts"], js({ typescript: true })),
  define("TSX", ["tsx"], js({ jsx: true, typescript: true })),
  define("JSON", ["json", "json5", "jsonc"], () => import("@codemirror/lang-json").then((m) => m.json())),
  define("HTML", ["html", "vue", "svelte"], () => import("@codemirror/lang-html").then((m) => m.html())),
  define("CSS", ["css", "scss", "less"], () => import("@codemirror/lang-css").then((m) => m.css())),
  define("XML", ["xml", "svg", "plist"], () => import("@codemirror/lang-xml").then((m) => m.xml())),
  define("YAML", ["yaml", "yml"], () => import("@codemirror/lang-yaml").then((m) => m.yaml())),
  define("Markdown", ["markdown", "md"], () => import("@codemirror/lang-markdown").then((m) => m.markdown())),
  define("Python", ["python", "py"], () => import("@codemirror/lang-python").then((m) => m.python())),
  define("Rust", ["rust", "rs"], () => import("@codemirror/lang-rust").then((m) => m.rust())),
  define("Go", ["go", "golang"], () => import("@codemirror/lang-go").then((m) => m.go())),
  define("C / C++", ["c", "cpp", "c++", "h", "hpp"], () => import("@codemirror/lang-cpp").then((m) => m.cpp())),
  define("Java", ["java"], () => import("@codemirror/lang-java").then((m) => m.java())),
  define("PHP", ["php"], () => import("@codemirror/lang-php").then((m) => m.php())),
  define("SQL", ["sql", "sqlite", "postgres", "mysql"], () => import("@codemirror/lang-sql").then((m) => m.sql())),
  define("Shell", ["shell", "sh", "bash", "zsh", "console"], () =>
    simple(import("@codemirror/legacy-modes/mode/shell").then((m) => m.shell))),
  define("Swift", ["swift"], () => simple(import("@codemirror/legacy-modes/mode/swift").then((m) => m.swift))),
  define("Ruby", ["ruby", "rb"], () => simple(import("@codemirror/legacy-modes/mode/ruby").then((m) => m.ruby))),
  define("C#", ["csharp", "cs", "c#"], () => simple(import("@codemirror/legacy-modes/mode/clike").then((m) => m.csharp))),
  define("Kotlin", ["kotlin", "kt"], () => simple(import("@codemirror/legacy-modes/mode/clike").then((m) => m.kotlin))),
  define("Lua", ["lua"], () => simple(import("@codemirror/legacy-modes/mode/lua").then((m) => m.lua))),
  define("TOML", ["toml", "ini"], () => simple(import("@codemirror/legacy-modes/mode/toml").then((m) => m.toml))),
  define("Diff", ["diff", "patch"], () => simple(import("@codemirror/legacy-modes/mode/diff").then((m) => m.diff))),
  define("Dockerfile", ["dockerfile", "docker"], () =>
    simple(import("@codemirror/legacy-modes/mode/dockerfile").then((m) => m.dockerFile))),
];
