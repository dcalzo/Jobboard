const QRCode = require("qrcode");

function calcularValoresPix(valor) {
    const texto = String(valor == null ? "" : valor).trim();
    if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(texto)) {
        throw new Error("The service amount is invalid for PIX.");
    }

    const normalizado = texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : texto;
    const [inteiros, decimais = ""] = normalizado.split(".");
    const centavos = Number(inteiros) * 100 + Number(decimais.padEnd(2, "0"));
    if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > 999999999999) {
        throw new Error("The service amount is invalid for PIX.");
    }
    const taxa = Math.floor((centavos * 15 + 50) / 100);
    if (taxa <= 0) {
        throw new Error("The platform fee must be at least R$ 0.01.");
    }
    return {
        valorServico: (centavos / 100).toFixed(2),
        taxaPlataforma: (taxa / 100).toFixed(2),
        valorTotal: ((centavos + taxa) / 100).toFixed(2)
    };
}

function normalizarChave(chave, tipo) {
    const valor = chave.trim();
    const tipoNormalizado = String(tipo || "").trim().toLowerCase();
    const documento = /^[\d.\-/]+$/.test(valor) ? valor.replace(/[.\-/]/g, "") : "";

    if ((!tipoNormalizado || tipoNormalizado === "email") && /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(valor) && valor.length <= 77) {
        return valor;
    }
    if ((!tipoNormalizado || tipoNormalizado === "aleatoria") && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor)) {
        return valor;
    }
    if ((!tipoNormalizado || tipoNormalizado === "cpf") && /^\d{11}$/.test(documento)) {
        return documento;
    }
    if ((!tipoNormalizado || tipoNormalizado === "cnpj") && /^\d{14}$/.test(documento)) {
        return documento;
    }
    if ((!tipoNormalizado || tipoNormalizado === "telefone") && /^\+[\d ()-]+$/.test(valor)) {
        const telefone = valor.replace(/[ ()-]/g, "");
        if (/^\+55\d{10,11}$/.test(telefone)) return telefone;
    }
    throw new Error("The registered PIX key or key type is invalid. Update the payment details.");
}

function textoBrCode(valor, limite, campo) {
    const texto = String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    if (!texto) throw new Error(`Register the professional's ${campo} in their profile to generate the PIX QR code.`);
    return texto.slice(0, limite).trim();
}

function campo(id, valor) {
    if (valor.length > 99) throw new Error("PIX QR code field is too long.");
    return id + String(valor.length).padStart(2, "0") + valor;
}

function crc16(texto) {
    let crc = 0xffff;
    for (const byte of Buffer.from(texto, "utf8")) {
        crc ^= byte << 8;
        for (let bit = 0; bit < 8; bit++) {
            crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1;
            crc &= 0xffff;
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
}

async function gerarQrPagamentoPix(conta, profissional, valor) {
    if (!conta || typeof conta.chave !== "string" || !conta.chave.trim()) return null;

    const chaveOriginal = conta.chave.trim();
    try {
        const chave = normalizarChave(chaveOriginal, conta.tipochave);
        const nome = textoBrCode(profissional && profissional.nome, 25, "name");
        const cidadeBrCode = textoBrCode(profissional && profissional.cidade, 15, "city");
        const contaPix = campo("00", "br.gov.bcb.pix") + campo("01", chave);
        const semCrc = campo("00", "01") + campo("26", contaPix) +
            campo("52", "0000") + campo("53", "986") + campo("54", valor) +
            campo("58", "BR") + campo("59", nome) + campo("60", cidadeBrCode) +
            campo("62", campo("05", "***")) + "6304";
        const codigoPagamento = semCrc + crc16(semCrc);
        return {
            valor: chaveOriginal,
            codigoPagamento,
            qrCode: await QRCode.toDataURL(codigoPagamento, { scale: 8, margin: 4, errorCorrectionLevel: "M" })
        };
    } catch (error) {
        console.error("Erro ao gerar QR code PIX:", error.message);
        return { valor: chaveOriginal, erro: error.message };
    }
}

module.exports = { calcularValoresPix, gerarQrPagamentoPix };
