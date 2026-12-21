const test = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const jsQR = require("jsqr");
const { PNG } = require("pngjs");
const { handlePayments } = require("./views/company/controller");

const service = {
    _id: "service-1",
    email: "company@example.com",
    developer: "professional@example.com",
    titleService: "Service",
    column: "postRev",
    tipoPagamento: "PIX",
    valor: "100"
};
const query = {
    email: service.email,
    profissionalSel: service.developer,
    taskservice: service.titleService,
    typeuser: "test"
};
const sortable = (items) => ({
    sort() { return this; },
    async exec() { return items; }
});

async function loadPaymentPage(accounts, selection = query, pixResult = { erro: "Payment provider unavailable" }) {
    const models = {
        task: { find: () => sortable([service]) },
        profissional: { find: () => sortable([{ email: service.developer, nome: "Professional" }]) },
        contasPagamentos: {
            find: (filter) => {
                assert.equal(filter.email, service.developer);
                assert.equal(filter.tipo, "PIX");
                return sortable(accounts);
            }
        }
    };
    const dependencies = {
        urlEncryption: { encryptQuery: () => "encrypted" },
        criarPagamentoPix: async () => pixResult
    };
    return handlePayments({ query: { ...selection } }, models, dependencies);
}

test("PIX QR code decodes to the selected professional's registered key", async () => {
    const key = "professional@example.com";
    const result = await loadPaymentPage([{ tipo: "PIX", chave: key }]);
    const image = PNG.sync.read(Buffer.from(result.data.chavePix.qrCode.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    assert.ok(decoded);
    assert.equal(decoded.data, key);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.ok(html.includes(key));
    assert.doesNotMatch(html, /name="buttonPay"/);
});

test("missing PIX key shows a message instead of a QR code", async () => {
    const result = await loadPaymentPage([]);
    assert.equal(result.data.chavePix, null);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /No PIX key is registered for the selected professional/);
    assert.doesNotMatch(html, /QR code containing the professional/);
});

test("PIX key QR is available when the service is selected by ID", async () => {
    const result = await loadPaymentPage(
        [{ tipo: "PIX", chave: "professional@example.com" }],
        { email: service.email, id: service._id, typeuser: "test" }
    );
    assert.ok(result.data.chavePix.qrCode);
    assert.equal(result.data.profissionalSel, service.developer);
});

test("platform QR code contains the configured PIX key even when payment generation fails", async (t) => {
    const previousKey = process.env.CHAVE_PIX_PLATAFORMA;
    t.after(() => {
        if (previousKey === undefined) delete process.env.CHAVE_PIX_PLATAFORMA;
        else process.env.CHAVE_PIX_PLATAFORMA = previousKey;
    });
    const key = "platform@example.com";
    process.env.CHAVE_PIX_PLATAFORMA = key;
    const result = await loadPaymentPage([{ tipo: "PIX", chave: "professional@example.com" }]);
    const image = PNG.sync.read(Buffer.from(result.data.chavePixPlataforma.qrCode.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    assert.ok(decoded);
    assert.equal(decoded.data, key);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /QR code containing the platform's PIX key/);
    assert.ok(html.includes(key));
});

test("missing platform key is reported without displaying a QR code", async (t) => {
    const previousKey = process.env.CHAVE_PIX_PLATAFORMA;
    t.after(() => {
        if (previousKey === undefined) delete process.env.CHAVE_PIX_PLATAFORMA;
        else process.env.CHAVE_PIX_PLATAFORMA = previousKey;
    });
    delete process.env.CHAVE_PIX_PLATAFORMA;
    const result = await loadPaymentPage([]);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /The platform PIX key is not configured/);
    assert.doesNotMatch(html, /QR code containing the platform's PIX key/);
});

test("payment details render without a registered professional PIX key", async () => {
    const result = await loadPaymentPage([], query, {
        qrCodeBase64: "image",
        qrCode: "payment code",
        qrCodeTaxaPlataforma: "platform payment code",
        valorServico: "100.00",
        taxaPlataforma: "15.00",
        valorTotal: "115.00"
    });
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /No PIX key is registered for the selected professional/);
    assert.doesNotMatch(html, /QR code containing the professional/);
});
