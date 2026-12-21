const test = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const jsQR = require("jsqr");
const { PNG } = require("pngjs");
const env = require("./dev.env");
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

function configurePlatformKey(t, configKey, environmentKey) {
    const hadConfigKey = Object.prototype.hasOwnProperty.call(env, "CHAVE_PIX_PLATAFORMA");
    const previousConfigKey = env.CHAVE_PIX_PLATAFORMA;
    const previousEnvironmentKey = process.env.CHAVE_PIX_PLATAFORMA;
    t.after(() => {
        if (hadConfigKey) env.CHAVE_PIX_PLATAFORMA = previousConfigKey;
        else delete env.CHAVE_PIX_PLATAFORMA;
        if (previousEnvironmentKey === undefined) delete process.env.CHAVE_PIX_PLATAFORMA;
        else process.env.CHAVE_PIX_PLATAFORMA = previousEnvironmentKey;
    });
    if (configKey === undefined) delete env.CHAVE_PIX_PLATAFORMA;
    else env.CHAVE_PIX_PLATAFORMA = configKey;
    if (environmentKey === undefined) delete process.env.CHAVE_PIX_PLATAFORMA;
    else process.env.CHAVE_PIX_PLATAFORMA = environmentKey;
}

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

test("PIX QR code decodes to the selected professional's registered key", async (t) => {
    configurePlatformKey(t, undefined, undefined);
    const key = "professional@example.com";
    const result = await loadPaymentPage([{ tipo: "PIX", chave: key }]);
    const image = PNG.sync.read(Buffer.from(result.data.chavePix.qrCode.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    assert.ok(decoded);
    assert.equal(decoded.data, key);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.ok(html.includes(key));
    assert.match(html, /id="professionalPixKey"[^>]*>professional@example\.com<\/textarea><br \/>\s*<span class="pix-copy-control">\s*<button type="button" onclick="copyPaymentText\('professionalPixKey', 'professionalPixCopyStatus'\)">Copy<\/button>\s*<span class="pix-copy-notice" id="professionalPixCopyStatus" role="status" aria-live="polite"><\/span>/);
    assert.doesNotMatch(html, /name="buttonPay"/);
});

test("missing PIX key shows a message instead of a QR code", async (t) => {
    configurePlatformKey(t, undefined, undefined);
    const result = await loadPaymentPage([]);
    assert.equal(result.data.chavePix, null);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /No PIX key is registered for the selected professional/);
    assert.doesNotMatch(html, /QR code containing the professional/);
    assert.doesNotMatch(html, /id="professionalPixKey"/);
});

test("PIX key QR is available when the service is selected by ID", async (t) => {
    configurePlatformKey(t, undefined, undefined);
    const result = await loadPaymentPage(
        [{ tipo: "PIX", chave: "professional@example.com" }],
        { email: service.email, id: service._id, typeuser: "test" }
    );
    assert.ok(result.data.chavePix.qrCode);
    assert.equal(result.data.profissionalSel, service.developer);
});

test("platform QR code contains the configured PIX key even when payment generation fails", async (t) => {
    const key = "platform@example.com";
    configurePlatformKey(t, key, "other@example.com");
    const result = await loadPaymentPage([{ tipo: "PIX", chave: "professional@example.com" }]);
    const image = PNG.sync.read(Buffer.from(result.data.chavePixPlataforma.qrCode.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    assert.ok(decoded);
    assert.equal(decoded.data, key);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /QR code containing the platform's PIX key/);
    assert.ok(html.includes(key));
    assert.match(html, /id="platformPixKey"[^>]*>platform@example\.com<\/textarea><br \/>\s*<span class="pix-copy-control platform-pix-copy">\s*<button type="button" onclick="copyPaymentText\('platformPixKey', 'platformPixCopyStatus'\)">Copy<\/button>\s*<span class="pix-copy-notice" id="platformPixCopyStatus" role="status" aria-live="polite"><\/span>/);
});

test("missing platform key is reported without displaying a QR code", async (t) => {
    configurePlatformKey(t, undefined, undefined);
    const result = await loadPaymentPage([]);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /The platform PIX key is not configured/);
    assert.doesNotMatch(html, /QR code containing the platform's PIX key/);
    assert.doesNotMatch(html, /id="platformPixKey"/);
});

test("platform PIX key falls back to the environment if absent from dev.env", async (t) => {
    configurePlatformKey(t, undefined, "environment@example.com");
    const result = await loadPaymentPage([]);
    const image = PNG.sync.read(Buffer.from(result.data.chavePixPlataforma.qrCode.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    assert.ok(decoded);
    assert.equal(decoded.data, "environment@example.com");
});

test("payment details render without a registered professional PIX key", async (t) => {
    configurePlatformKey(t, undefined, undefined);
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
