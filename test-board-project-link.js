const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("views/board/index.html", "utf8");
const functionMatch = html.match(/function setExternalLink\([^]*?function jobTask\([^]*?\n                \}/);
assert.ok(functionMatch, "board link functions must be present");

const elements = {};
const warnings = [];
const context = {
  URL,
  TypeError,
  console: { warn: (...args) => warnings.push(args) },
  document: {
    getElementById(id) {
      if (!elements[id]) {
        elements[id] = {
          removeAttribute(name) { delete this[name]; }
        };
      }
      return elements[id];
    }
  }
};
vm.runInNewContext(functionMatch[0], context);

function openTask(url) {
  context.jobTask("title", "description", "value", "developer", "email", "git", url);
  return elements.url_project_link;
}

assert.equal(openTask("example.com/document?x=1").href, "https://example.com/document?x=1");
assert.equal(elements.url_project.textContent, "example.com/document?x=1");
assert.equal(openTask("http://example.com/path").href, "http://example.com/path");
assert.equal(openTask("//example.com/path").href, "https://example.com/path");
assert.equal(openTask("example.com:8080/path").href, "https://example.com:8080/path");
assert.equal(openTask("javascript:alert(1)").href, undefined);
assert.equal(elements.url_project_link.title, "Invalid project URL");
assert.equal(openTask("/relative-path").href, undefined);
assert.equal(openTask("").href, undefined);
assert.equal(elements.url_project_link.title, undefined);
assert.equal(warnings.length, 2);
assert.match(html, /<a id="url_project_link"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);

function openGit(url) {
  context.jobTask("title", "description", "value", "developer", "email", url, "example.com");
  return elements.git_link;
}

assert.equal(openGit("github.com/user/repo").href, "https://github.com/user/repo");
assert.equal(elements.git.textContent, "github.com/user/repo");
assert.equal(openGit("http://example.com/repo").href, "http://example.com/repo");
assert.equal(openGit("//github.com/user/repo").href, "https://github.com/user/repo");
assert.equal(openGit("example.com:8080/repo").href, "https://example.com:8080/repo");
assert.equal(openGit("javascript:alert(1)").href, undefined);
assert.equal(elements.git_link.title, "Invalid Git URL");
assert.equal(openGit("/relative-path").href, undefined);
assert.equal(openGit("").href, undefined);
assert.equal(elements.git_link.title, undefined);
assert.equal(elements.url_project_link.href, "https://example.com/");
assert.equal(warnings.length, 4);
assert.match(html, /<a id="git_link"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
console.log("Board external link tests passed.");
