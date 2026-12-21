const test = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const { handlePayments } = require("./views/company/controller");

const service = {
    _id: "bitcoin-service",
    email: "company@example.com",
    developer: "professional@example.com",
    titleService: "Service",
    column: "postRev",
    tipoPagamento: "Bitcoin",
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

async function loadPage(accounts, tasks = [service], selection = query) {
    const models = {
        task: { find: () => sortable(tasks) },
        profissional: { find: () => sortable([{ email: service.developer, nome: "Professional" }]) },
        contasPagamentos: {
            find: (filter) => {
                assert.equal(filter.email, service.developer);
                assert.equal(filter.tipo, "Bitcoin");
                return sortable(accounts);
            }
        }
    };
    const dependencies = {
        urlEncryption: { encryptQuery: () => "encrypted" },
        criarPagamentoBitcoinLightning: () => { throw new Error("Unexpected payment creation"); }
    };
    const result = await handlePayments({ query: { ...selection } }, models, dependencies);
    return ejs.renderFile("views/company/pagamento/index.html", result.data);
}

test("shows the selected professional's Bitcoin address and network without creating a payment", async () => {
    const html = await loadPage(
        [{ tipo: "Bitcoin", nome: "Professional", redeBTC: "btc", enderecoBTC: "example-bitcoin-address" }],
        [{ ...service, developer: "other@example.com", tipoPagamento: "PIX" }, service]
    );
    assert.match(html, /Account holder: Professional/);
    assert.match(html, /Network: btc/);
    assert.match(html, /Bitcoin address \(copy and paste\):/);
    assert.match(html, /readonly>example-bitcoin-address<\/textarea>/);
    assert.match(html, /id="professionalBitcoinAddress"[^>]*>example-bitcoin-address<\/textarea><br \/>\s*<button type="button" onclick="copyPaymentText\('professionalBitcoinAddress', 'professionalBitcoinCopyStatus'\)">Copy<\/button>/);
    assert.match(html, /Service amount: R\$ 100/);
    assert.match(html, /Platform fee \(15%\): R\$ 15,00/);
    assert.doesNotMatch(html, /name="buttonPay"/);
});

test("reports a missing Bitcoin address", async () => {
    const html = await loadPage([]);
    assert.match(html, /No Bitcoin address is registered for the selected professional/);
    assert.doesNotMatch(html, /Bitcoin address \(copy and paste\):/);
    assert.doesNotMatch(html, /id="professionalBitcoinAddress"/);
});

test("warns when the Bitcoin network is missing or testnet", async () => {
    const noNetwork = await loadPage([{ tipo: "Bitcoin", enderecoBTC: "example-address" }]);
    assert.match(noNetwork, /Confirm the network with the professional/);
    const unknownNetwork = await loadPage([{ tipo: "Bitcoin", redeBTC: "unknown", enderecoBTC: "example-address" }]);
    assert.match(unknownNetwork, /Confirm the network with the professional/);
    const testnet = await loadPage([{ tipo: "Bitcoin", redeBTC: "testnet", enderecoBTC: "example-test-address" }]);
    assert.match(testnet, /do not send real Bitcoin to this address/);
});

test("shows the platform Bitcoin address and network without creating a payment", async (t) => {
    const previousAddress = process.env.ENDERECO_BITCOIN_PLATAFORMA;
    const previousNetwork = process.env.REDE_BITCOIN_PLATAFORMA;
    t.after(() => {
        if (previousAddress === undefined) delete process.env.ENDERECO_BITCOIN_PLATAFORMA;
        else process.env.ENDERECO_BITCOIN_PLATAFORMA = previousAddress;
        if (previousNetwork === undefined) delete process.env.REDE_BITCOIN_PLATAFORMA;
        else process.env.REDE_BITCOIN_PLATAFORMA = previousNetwork;
    });
    process.env.ENDERECO_BITCOIN_PLATAFORMA = "platform-bitcoin-address";
    process.env.REDE_BITCOIN_PLATAFORMA = "btc";
    const html = await loadPage([{ tipo: "Bitcoin", redeBTC: "btc", enderecoBTC: "professional-bitcoin-address" }]);
    assert.match(html, /readonly>professional-bitcoin-address<\/textarea>/);
    assert.match(html, /readonly>platform-bitcoin-address<\/textarea>/);
    assert.match(html, /id="platformBitcoinAddress"[^>]*>platform-bitcoin-address<\/textarea><br \/>\s*<button type="button" onclick="copyPaymentText\('platformBitcoinAddress', 'platformBitcoinCopyStatus'\)">Copy<\/button>/);
    assert.match(html, /Pay the professional and platform separately/);
    assert.doesNotMatch(html, /name="buttonPay"/);

    const oldRequest = await loadPage([], [service], { ...query, buttonPay: "Pay", tipoPagamento: "Bitcoin" });
    assert.match(oldRequest, /readonly>platform-bitcoin-address<\/textarea>/);
});

test("reports a missing platform address and warns about its network", async (t) => {
    const previousAddress = process.env.ENDERECO_BITCOIN_PLATAFORMA;
    const previousNetwork = process.env.REDE_BITCOIN_PLATAFORMA;
    t.after(() => {
        if (previousAddress === undefined) delete process.env.ENDERECO_BITCOIN_PLATAFORMA;
        else process.env.ENDERECO_BITCOIN_PLATAFORMA = previousAddress;
        if (previousNetwork === undefined) delete process.env.REDE_BITCOIN_PLATAFORMA;
        else process.env.REDE_BITCOIN_PLATAFORMA = previousNetwork;
    });
    delete process.env.ENDERECO_BITCOIN_PLATAFORMA;
    delete process.env.REDE_BITCOIN_PLATAFORMA;
    const missing = await loadPage([]);
    assert.match(missing, /The platform Bitcoin address is not configured/);
    assert.doesNotMatch(missing, /id="platformBitcoinAddress"/);
    process.env.ENDERECO_BITCOIN_PLATAFORMA = "platform-test-address";
    assert.match(await loadPage([]), /Confirm the platform network before sending Bitcoin/);
    process.env.REDE_BITCOIN_PLATAFORMA = "testnet";
    assert.match(await loadPage([]), /do not send real Bitcoin to this address/);
});
