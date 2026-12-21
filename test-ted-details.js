const test = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const { handlePayments } = require("./views/company/controller");

const service = {
    _id: "ted-service",
    email: "company@example.com",
    developer: "professional@example.com",
    titleService: "Service",
    column: "postRev",
    tipoPagamento: "bancodeposito",
    valor: "100"
};
const envValues = {
    TITULAR_CONTA_PLATAFORMA: "Platform holder",
    DOCUMENTO_CONTA_PLATAFORMA: "00.000.000/0001-00",
    BANCO_CONTA_PLATAFORMA: "001",
    AGENCIA_CONTA_PLATAFORMA: "0001",
    NUMERO_CONTA_PLATAFORMA: "12345-6",
    TIPO_CONTA_PLATAFORMA: "Corrente"
};
const sortable = (items) => ({
    sort() { return this; },
    async exec() { return items; }
});

function configureEnvironment(t, values) {
    const previous = Object.fromEntries(Object.keys(envValues).map(key => [key, process.env[key]]));
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    for (const key of Object.keys(envValues)) {
        if (values[key] === undefined) delete process.env[key];
        else process.env[key] = values[key];
    }
}

async function loadPage(accounts, buttonPay) {
    const models = {
        task: { find: () => sortable([service]) },
        profissional: { find: () => sortable([{ email: service.developer, nome: "Professional" }]) },
        contasPagamentos: {
            find: (filter) => {
                assert.equal(filter.email, service.developer);
                assert.equal(filter.tipo, "bancodeposito");
                return sortable(accounts);
            }
        }
    };
    const req = {
        query: {
            email: service.email,
            profissionalSel: service.developer,
            taskservice: service.titleService,
            tipoPagamento: service.tipoPagamento,
            typeuser: "test",
            buttonPay
        }
    };
    const dependencies = {
        urlEncryption: { encryptQuery: () => "encrypted" },
        criarTransferenciaPagBank: () => { throw new Error("Unexpected transfer"); }
    };
    const result = await handlePayments(req, models, dependencies);
    return ejs.renderFile("views/company/pagamento/index.html", result.data);
}

test("shows professional and platform TED accounts without sending a transfer", async (t) => {
    configureEnvironment(t, envValues);
    const html = await loadPage([{
        tipo: "bancodeposito",
        nome: "Professional holder",
        banco: "237",
        agencia: 12,
        numeroConta: "7890-1",
        tipoConta: "Poupança"
    }], "Pay");
    assert.match(html, /Account holder: Professional holder/);
    assert.match(html, /Account holder: Platform holder/);
    assert.match(html, /Document: 00\.000\.000\/0001-00/);
    assert.match(html, /Bank: 001/);
    assert.match(html, /Branch: 0001/);
    assert.match(html, /Account: 12345-6/);
    assert.match(html, /Account type: Corrente/);
    assert.match(html, /Pay the professional and platform fee separately/);
    assert.match(html, /Platform fee \(15%\): R\$ 15,00/);
    assert.doesNotMatch(html, /name="buttonPay"/);
});

test("reports missing or incomplete platform bank details", async (t) => {
    configureEnvironment(t, {});
    const missing = await loadPage([]);
    assert.match(missing, /The platform bank account is not configured or is incomplete/);
    process.env.TITULAR_CONTA_PLATAFORMA = "Incomplete holder";
    const incomplete = await loadPage([]);
    assert.match(incomplete, /The platform bank account is not configured or is incomplete/);
    assert.doesNotMatch(incomplete, /Incomplete holder/);
});
