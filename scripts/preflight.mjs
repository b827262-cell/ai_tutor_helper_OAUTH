#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const checks = [];
const warnings = [];

function pass(label) {
  checks.push({ label, ok: true });
}

function fail(label, detail) {
  checks.push({ label, ok: false, detail });
}

function warn(label, detail) {
  warnings.push({ label, detail });
}

function run(command, commandArgs) {
  return spawnSync(command, commandArgs, {
    cwd: root,
    encoding: "utf8",
  });
}

function readJson(path) {
  const text = readFileSync(path, "utf8");
  return JSON.parse(text);
}

function validateSmartBookPackage(path, value) {
  const chapters = Array.isArray(value.chapters) ? value.chapters : [];
  const pages = Array.isArray(value.pages) ? value.pages : [];
  const errors = [];

  if (!value || typeof value !== "object") errors.push("root must be an object");
  if (!Array.isArray(value.chapters)) errors.push("missing chapters[]");
  if (!Array.isArray(value.pages)) errors.push("missing pages[]");

  chapters.forEach((chapter, index) => {
    if (!chapter?.title || typeof chapter.title !== "string") {
      errors.push(`chapters[${index}] missing title`);
    }
    const startPage = Number(chapter?.startPage);
    if (!Number.isFinite(startPage) || startPage < 1) {
      errors.push(`chapters[${index}] invalid startPage`);
    }
    if (chapter?.endPage != null) {
      const endPage = Number(chapter.endPage);
      if (!Number.isFinite(endPage) || endPage < startPage) {
        errors.push(`chapters[${index}] invalid endPage`);
      }
    }
  });

  pages.forEach((page, index) => {
    const pageNumber = Number(page?.pageNumber ?? page?.page);
    if (!Number.isFinite(pageNumber) || pageNumber < 1) {
      errors.push(`pages[${index}] invalid pageNumber`);
    }
    if (typeof page?.text !== "string" && typeof page?.markdown !== "string") {
      errors.push(`pages[${index}] missing text or markdown`);
    }
  });

  if (errors.length) fail(`validate ${path}`, errors.slice(0, 12).join("; "));
  else pass(`validate ${path}`);
}

function validateQuestions(path, value) {
  const questions = Array.isArray(value) ? value : Array.isArray(value?.questions) ? value.questions : [];
  const errors = [];

  if (!questions.length) errors.push("missing questions[]");
  questions.forEach((question, index) => {
    if (question.question_number == null && question.questionNumber == null && question.number == null) {
      errors.push(`questions[${index}] missing question number`);
    }
    if (!question.question || typeof question.question !== "string") {
      errors.push(`questions[${index}] missing question text`);
    }
    const options = question.options;
    if (options && typeof options === "object") {
      const labels = Array.isArray(options)
        ? options.map((item) => item?.label)
        : Object.keys(options);
      const duplicate = labels.find((label, labelIndex) => labels.indexOf(label) !== labelIndex);
      if (duplicate) errors.push(`questions[${index}] duplicate option ${duplicate}`);
    }
  });

  if (errors.length) fail(`validate ${path}`, errors.slice(0, 12).join("; "));
  else pass(`validate ${path}`);
}

function validateImportJson(path) {
  if (!existsSync(path)) {
    fail(`validate ${path}`, "file does not exist");
    return;
  }
  if (extname(path).toLowerCase() !== ".json") {
    warn(`skip ${path}`, "not a JSON file");
    return;
  }
  try {
    const value = readJson(path);
    if (path.endsWith("smart_book_package.json") || Array.isArray(value?.chapters) || Array.isArray(value?.pages)) {
      validateSmartBookPackage(path, value);
      return;
    }
    validateQuestions(path, value);
  } catch (error) {
    fail(`validate ${path}`, error instanceof Error ? error.message : String(error));
  }
}

function checkPackageScripts() {
  try {
    const pkg = readJson(resolve(root, "package.json"));
    const requiredScripts = ["check", "build", "preflight"];
    const missing = requiredScripts.filter((name) => !pkg.scripts?.[name]);
    if (missing.length) fail("package scripts", `missing ${missing.join(", ")}`);
    else pass("package scripts");
  } catch (error) {
    fail("package scripts", error instanceof Error ? error.message : String(error));
  }
}

function checkConflictMarkers() {
  const result = run("git", [
    "grep",
    "-n",
    "-E",
    "^(<<<<<<<|=======|>>>>>>>)",
    "--",
    ":!package-lock.json",
    ":!pnpm-lock.yaml",
    ":!test_output/**",
  ]);
  if (result.status === 0) fail("merge conflict markers", result.stdout.trim().slice(0, 1000));
  else pass("merge conflict markers");
}

function checkGeneratedGitStatus() {
  const result = run("git", ["status", "--porcelain", "--", "ai_tutor_gui/full_pdf_analysis_outputs", "ai_tutor_gui/ocr_test_outputs", "ai_tutor_gui/question_split_outputs", "ai_tutor_gui/__pycache__", "ai_tutor_gui/modules/__pycache__", "test_output"]);
  const output = result.stdout.trim();
  if (output) {
    warn("generated files in git status", output.slice(0, 1200));
  } else {
    pass("generated files ignored");
  }
}

function checkStagedGeneratedFiles() {
  const result = run("git", ["diff", "--cached", "--name-only"]);
  const staged = result.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .filter((path) => /(^|\/)(__pycache__|full_pdf_analysis_outputs|ocr_test_outputs|question_split_outputs|test_output)(\/|$)/.test(path));
  if (staged.length) fail("staged generated files", staged.join("\n"));
  else pass("staged generated files");
}

checkPackageScripts();
checkConflictMarkers();
checkGeneratedGitStatus();
checkStagedGeneratedFiles();

args.forEach((arg) => validateImportJson(resolve(process.cwd(), arg)));

const failed = checks.filter((check) => !check.ok);
for (const check of checks) {
  const icon = check.ok ? "OK" : "FAIL";
  console.log(`[${icon}] ${check.label}${check.detail ? `\n      ${check.detail}` : ""}`);
}
for (const item of warnings) {
  console.log(`[WARN] ${item.label}${item.detail ? `\n       ${item.detail}` : ""}`);
}

if (failed.length) {
  console.error(`\nPreflight failed: ${failed.length} issue(s).`);
  process.exit(1);
}

console.log("\nPreflight passed.");
