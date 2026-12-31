const test = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const jsQR = require("jsqr");
const { PNG } = require("pngjs");
const { handlePayments } = require("./views/company/controller");
const { calcularValoresPix, gerarQrPagamentoPix } = require("./views/tiposPagamentos/pixEstatico");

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
const professionalAccount = { tipo: "PIX", nome: "Outro nome", tipochave: "email", chave: "professional@example.com" };
const platformAccount = { tipo: "PIX", nome: "Plataforma Caju", cidade: "São Paulo", tipochave: "email", chave: "platform@example.com" };
const sortable = (items) => ({
    sort() { return this; },
    async exec() { return items; }
});

async function loadPaymentPage(accounts, selection = query, platformAccounts = [], overrides = {}) {
    const models = {
        task: { find: () => sortable([{ ...service, ...overrides.service }]) },
        profissional: { find: () => sortable([{ email: service.developer, nome: "Maria da Silva", cidade: "Belo Horizonte", ...overrides.professional }]) },
        contasPagamentos: {
            find: (filter) => {
                assert.equal(filter.email, service.developer);
                assert.equal(filter.tipo, "PIX");
                return sortable(accounts);
            }
        },
        contaPlataforma: {
            find: (filter) => {
                assert.deepEqual(filter, { tipo: { $in: ["PIX", "Bitcoin", "bancodeposito"] } });
                return sortable(platformAccounts);
            }
        }
    };
    const dependencies = {
        urlEncryption: { encryptQuery: () => "encrypted" },
        criarPagamentoPix: () => { throw new Error("Must not create a Mercado Pago payment"); }
    };
    return handlePayments({ query: { ...selection } }, models, dependencies);
}

function decodeQr(dataUrl) {
    const image = PNG.sync.read(Buffer.from(dataUrl.split(",")[1], "base64"));
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    assert.ok(decoded, "QR code must be readable");
    return decoded.data;
}

function fields(payload) {
    const result = {};
    for (let offset = 0; offset < payload.length;) {
        const id = payload.slice(offset, offset + 2);
        const length = Number(payload.slice(offset + 2, offset + 4));
        assert.ok(Number.isInteger(length));
        const value = payload.slice(offset + 4, offset + 4 + length);
        assert.equal(value.length, length);
        result[id] = value;
        offset += 4 + length;
    }
    return result;
}

function checksum(text) {
    let crc = 0xffff;
    for (const byte of Buffer.from(text, "utf8")) {
        crc ^= byte << 8;
        for (let i = 0; i < 8; i++) {
            crc = (crc * 2) ^ ((crc & 0x8000) ? 0x1021 : 0);
            crc &= 0xffff;
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
}

function assertPixPayload(payload, key, amount, name, city) {
    const data = fields(payload);
    assert.equal(data["00"], "01");
    assert.deepEqual(fields(data["26"]), { "00": "br.gov.bcb.pix", "01": key });
    assert.equal(data["52"], "0000");
    assert.equal(data["53"], "986");
    assert.equal(data["54"], amount);
    assert.equal(data["58"], "BR");
    assert.equal(data["59"], name);
    assert.equal(data["60"], city);
    assert.deepEqual(fields(data["62"]), { "05": "***" });
    assert.equal(data["63"], checksum(payload.slice(0, -4)));
}

test("PIX checksum matches the published BR Code example", async () => {
    const example = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    assert.equal(checksum(example), "1D3D");
    const result = await gerarQrPagamentoPix(
        { chave: "123e4567-e12b-12d1-a456-426655440000" }, { nome: "Fulano de Tal", cidade: "Brasilia" }, "100.00"
    );
    assert.equal(result.codigoPagamento, "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865406100.005802BR5913FULANO DE TAL6008BRASILIA62070503***63040ED0");
});

test("PIX QR codes contain valid separate BR Codes for the registered recipients and amounts", async () => {
    const result = await loadPaymentPage([professionalAccount], query, [platformAccount]);
    const professional = result.data.chavePix;
    const platform = result.data.chavePixPlataforma;
    assert.equal(decodeQr(professional.qrCode), professional.codigoPagamento);
    assert.equal(decodeQr(platform.qrCode), platform.codigoPagamento);
    assertPixPayload(professional.codigoPagamento, professionalAccount.chave, "100.00", "MARIA DA SILVA", "BELO HORIZONTE");
    assertPixPayload(platform.codigoPagamento, platformAccount.chave, "15.00", "MARIA DA SILVA", "BELO HORIZONTE");
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.ok(html.includes(professional.codigoPagamento));
    assert.ok(html.includes(platform.codigoPagamento));
    assert.match(html, /id="professionalPixCode"/);
    assert.match(html, /id="platformPixCode"/);
    assert.match(html, /Service: R\$ 100,00/);
    assert.match(html, /Platform fee \(15%\): R\$ 15,00/);
    assert.match(html, /Total: R\$ 115,00/);
    assert.match(html, /Confirm the recipient and amount/);
    assert.match(html, /Both QR codes use the selected professional&#39;s profile name and city|Both QR codes use the selected professional's profile name and city/);
    assert.doesNotMatch(html, /name="buttonPay"/);
});

test("PIX codes work when the service is selected by ID", async () => {
    const result = await loadPaymentPage(
        [professionalAccount], { email: service.email, id: service._id, typeuser: "test" }, [platformAccount]
    );
    assert.equal(result.data.profissionalSel, service.developer);
    assertPixPayload(decodeQr(result.data.chavePix.qrCode), professionalAccount.chave, "100.00", "MARIA DA SILVA", "BELO HORIZONTE");
});

test("missing profile name or city prevents both payment codes", async () => {
    const result = await loadPaymentPage([professionalAccount], query, [platformAccount], { professional: { cidade: "" } });
    assert.match(result.data.chavePix.erro, /professional's city/);
    assert.match(result.data.chavePixPlataforma.erro, /professional's city/);
    assert.equal(result.data.chavePix.qrCode, undefined);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /Register the professional&#39;s city/);
    assert.doesNotMatch(html, /PIX payment QR code/);

    const missingName = await loadPaymentPage([professionalAccount], query, [platformAccount], { professional: { nome: "" } });
    assert.match(missingName.data.chavePix.erro, /professional's name/);
    assert.match(missingName.data.chavePixPlataforma.erro, /professional's name/);
    assert.equal(missingName.data.chavePix.qrCode, undefined);
    assert.equal(missingName.data.chavePixPlataforma.qrCode, undefined);
});

test("missing keys show a message instead of a QR code", async () => {
    const result = await loadPaymentPage([]);
    assert.equal(result.data.chavePix, null);
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /No PIX key is registered for the selected professional/);
    assert.match(html, /The platform PIX key is not configured/);
    assert.doesNotMatch(html, /PIX payment QR code/);
});

test("invalid PIX keys and amounts do not generate payment codes", async () => {
    const invalidKey = await loadPaymentPage([{ ...professionalAccount, chave: "not-a-key" }], query, [platformAccount]);
    assert.match(invalidKey.data.chavePix.erro, /PIX key or key type is invalid/);
    assert.ok(invalidKey.data.chavePixPlataforma.qrCode);

    for (const valor of ["0", "1.234", "0.001", "-10", "abc", "0.01"]) {
        const result = await loadPaymentPage([professionalAccount], query, [platformAccount], { service: { valor } });
        const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
        assert.match(html, /Unable to generate the PIX payment details/);
        assert.doesNotMatch(html, /PIX payment QR code/);
        assert.doesNotMatch(html, /No PIX key is registered/);
    }
});

test("PIX amounts are rounded in cents and formatted as BRL", () => {
    assert.deepEqual(calcularValoresPix("1.234,56"), { valorServico: "1234.56", taxaPlataforma: "185.18", valorTotal: "1419.74" });
    assert.deepEqual(calcularValoresPix("0,10"), { valorServico: "0.10", taxaPlataforma: "0.02", valorTotal: "0.12" });
});

test("formatted PIX values do not render conflicting duplicate totals", async () => {
    const result = await loadPaymentPage([professionalAccount], query, [platformAccount], { service: { valor: "1.234,56" } });
    const html = await ejs.renderFile("views/company/pagamento/index.html", result.data);
    assert.match(html, /Total: R\$ 1419,74/);
    assert.doesNotMatch(html, /NaN|Service amount: \$/);
});

test("formatted document and international phone keys are normalized in the payload", async () => {
    const cpf = await gerarQrPagamentoPix({ tipochave: "cpf", chave: "123.456.789-01" }, { nome: "Maria", cidade: "Recife" }, "1.00");
    assertPixPayload(decodeQr(cpf.qrCode), "12345678901", "1.00", "MARIA", "RECIFE");
    const phone = await gerarQrPagamentoPix({ tipochave: "telefone", chave: "+55 (11) 99999-9999" }, { nome: "Maria", cidade: "Recife" }, "1.00");
    assertPixPayload(decodeQr(phone.qrCode), "+5511999999999", "1.00", "MARIA", "RECIFE");
});

test("platform account query errors are propagated", async () => {
    const error = new Error("Database unavailable");
    const models = {
        task: { find: () => sortable([]) },
        profissional: { find: () => sortable([]) },
        contasPagamentos: {},
        contaPlataforma: { find: () => ({ sort: () => ({ exec: async () => { throw error; } }) }) }
    };
    await assert.rejects(handlePayments({ query: { email: service.email } }, models, {}), error);
});

test("platform accounts use a separate MongoDB collection and expose the PIX city", () => {
    const contaPlataforma = require("./contaPlataforma");
    const contasPagamento = require("./contasPagamento");
    assert.equal(contaPlataforma.collection.name, "contaPlataforma");
    assert.notEqual(contaPlataforma.collection.name, contasPagamento.collection.name);
    assert.ok(contaPlataforma.schema.path("cidade"));
});
