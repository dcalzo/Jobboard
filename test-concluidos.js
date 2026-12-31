const test = require("node:test");
const assert = require("node:assert/strict");
const { handleConcluidos } = require("./views/company/controller");

const sortable = (items) => ({
    sort() { return this; },
    async exec() { return items; }
});

function createContext(overrides = {}) {
    const service = {
        _id: "service-1",
        email: "company@example.com",
        developer: "professional@example.com",
        column: "postRev",
        valor: "100",
        ...overrides
    };
    const accounting = [];
    const models = {
        task: {
            findOneAndUpdate(filter, changes) {
                return { async exec() {
                    if (filter._id !== service._id) return null;
                    Object.assign(service, changes.$set);
                    return { ...service };
                } };
            },
            updateOne(filter, changes) {
                return { async exec() {
                    assert.equal(filter._id, service._id);
                    const matches = service.column === filter.column &&
                        ["comprovante", "comprovantePlataforma"].every((field) => {
                            const condition = filter[field];
                            return condition && condition.$type === "string" &&
                                typeof service[field] === "string" && condition.$regex.test(service[field]);
                        });
                    if (matches) Object.assign(service, changes.$set);
                } };
            },
            findById: () => ({ exec: async () => ({ ...service }) }),
            find: () => sortable([service])
        },
        contratante: { find: () => sortable([]) },
        profissional: { find: () => sortable([]) }
    };

    async function save(receipts, contabilidade) {
        return handleConcluidos({
            query: {
                id: service._id,
                email: service.email,
                developer: service.developer,
                taskServ: "altera",
                contabilidade,
                ...receipts
            }
        }, models, { salvarLancamentoContabilidade: async (entry) => accounting.push(entry) });
    }

    return { service, accounting, models, save };
}

test("saving receipts separately concludes the task only after both are present", async () => {
    for (const [first, second] of [
        ["comprovante", "comprovantePlataforma"],
        ["comprovantePlataforma", "comprovante"]
    ]) {
        const context = createContext();
        await context.save({ [first]: `${first}.pdf` }, first);
        assert.equal(context.service.column, "postRev");
        await context.save({ [second]: `${second}.pdf` }, second);
        assert.equal(context.service.column, "postEnd");
        assert.equal(context.service.comprovante, "comprovante.pdf");
        assert.equal(context.service.comprovantePlataforma, "comprovantePlataforma.pdf");
        assert.equal(context.accounting.length, 2);
    }
});

test("saving both receipts together concludes the task", async () => {
    const context = createContext();
    await context.save({ comprovante: "professional.pdf", comprovantePlataforma: "platform.pdf" });
    assert.equal(context.service.column, "postEnd");
    assert.equal(context.service.comprovante, "professional.pdf");
    assert.equal(context.service.comprovantePlataforma, "platform.pdf");
});

test("empty or whitespace receipts do not conclude the task", async () => {
    for (const value of ["", "  \n "]) {
        const context = createContext();
        await context.save({ comprovante: "professional.pdf", comprovantePlataforma: value });
        assert.equal(context.service.column, "postRev");
    }
});

test("saving receipts does not conclude tasks in another column", async () => {
    const context = createContext({ column: "postDev" });
    await context.save({ comprovante: "professional.pdf", comprovantePlataforma: "platform.pdf" });
    assert.equal(context.service.column, "postDev");
});

test("database errors during completion are reported", async () => {
    const context = createContext();
    context.models.task.updateOne = () => ({ exec: async () => { throw new Error("Database unavailable"); } });
    const result = await context.save({ comprovante: "professional.pdf" }, "comprovante");
    assert.equal(result.statusCode, 500);
    assert.match(result.error, /Não foi possível/);
    assert.equal(context.accounting.length, 0);
});
