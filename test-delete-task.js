const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const ejs = require("ejs");
const { handleCreateTask } = require("./views/company/controller");

const email = "empresa@example.com";

async function excluir(column, owner = email) {
    let tasks = [{ _id: "abc", email: owner, column, idtask: 1, titleService: "Job" }];
    const query = (value) => ({ sort: () => ({ exec: async () => value }) });
    const models = {
        task: {
            findOneAndDelete: (filter) => ({
                exec: async () => {
                    const found = tasks.find(item =>
                        Object.entries(filter).every(([key, value]) => item[key] === value));
                    tasks = tasks.filter(item => item !== found);
                    return found || null;
                }
            }),
            find: () => query(tasks)
        },
        contratante: { find: () => query([]) }
    };
    const result = await handleCreateTask({
        query: { taskServ: "Delete Service", selectedTaskId: "abc", email }
    }, models);
    return { tasks, data: result.data };
}

test("deletes an open service owned by the company", async () => {
    const { tasks, data } = await excluir("post");
    assert.equal(tasks.length, 0);
    assert.equal(data.msgRole, "status");
});

test("keeps services that are not open or belong to someone else", async () => {
    for (const [column, owner] of [["postDev"], ["postRev"], ["postEnd"], ["post", "outra@example.com"]]) {
        const { tasks, data } = await excluir(column, owner);
        assert.equal(tasks.length, 1);
        assert.equal(data.msgRole, "alert");
    }
});

test("enables delete only for a selected open service and does not reuse task numbers", async () => {
    const render = (selected) => ejs.renderFile(path.join(__dirname, "views/company/task/index.html"), {
        typeuser: "", count: [{ _id: "a", idtask: 3, column: selected }], Login: "a", email, senha: "x",
        msg: "", msgRole: "status", selectedTask: { _id: "a", column: selected }
    });
    const deleteButton = /<button[^>]*id="deleteService"[^>]*>/;

    const open = await render("post");
    assert.doesNotMatch(open.match(deleteButton)[0], /disabled/);
    assert.match(open, /name="count" value="4"/);
    assert.match((await render("postDev")).match(deleteButton)[0], /disabled/);
});
