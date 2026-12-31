/**
 * Controlador de rotas da empresa (Contractor)
 * Extrai toda a lógica de menu do arquivo principal index.js
 * Trata: createTask, pagamentos, histórico, ficha cadastral, tarefas concluídas, chat, etc.
 */

const { queryParameter } = require("../../urlEncryption");
const QRCode = require("qrcode");

async function gerarQrChavePix(chave) {
    if (typeof chave !== "string" || !chave.trim()) {
        return null;
    }

    const valor = chave.trim();
    try {
        return { valor, qrCode: await QRCode.toDataURL(valor, { width: 256, margin: 4 }) };
    } catch (error) {
        console.error("Erro ao gerar QR code da chave PIX:", error);
        return { valor, erro: "Unable to generate the PIX key QR code." };
    }
}

/**
 * Handler para menu "createTask"
 * Salva novo serviço/tarefa
 */
async function handleCreateTask(req, models) {
    const { task, contratante } = models;
    let msg = "";
    let msgRole = "status";

    if (req.query.taskServ == "Delete Service") {
        try {
            const deletedTask = req.query.selectedTaskId
                ? await task.findOneAndDelete({
                    _id: req.query.selectedTaskId,
                    email: req.query.email,
                    column: "post"
                }).exec()
                : null;

            if (deletedTask) {
                msg = "service deleted successfully";
            } else {
                msg = "Only your open services can be deleted.";
                msgRole = "alert";
            }
        } catch (error) {
            console.error("Erro ao excluir serviço:", error);
            msg = "Unable to delete service.";
            msgRole = "alert";
        }
    } else if (req.query.taskServ == "Save Service" ||
        req.query.taskServ == "Update Service" ||
        req.query.taskServ == "Salvar Serviço") {
        const requiredServiceFields = [
            req.query.titleService,
            req.query.description,
            req.query.valor,
            req.query.gitLocal,
            req.query.urlDoc
        ];
        const paymentMethods = ["PIX", "Bitcoin", "bancodeposito"];
        const formIsComplete = requiredServiceFields.every(value =>
            typeof value === "string" && value.trim().length > 0
        ) && paymentMethods.includes(req.query.tipoPagamento);

        if (!formIsComplete) {
            msg = "Please fill in all fields and select a payment method.";
            msgRole = "alert";
        } else if (req.query.selectedTaskId) {
            try {
                const updatedTask = await task.findOneAndUpdate(
                    { _id: req.query.selectedTaskId, email: req.query.email },
                    {
                        $set: {
                            titleService: req.query.titleService,
                            description: req.query.description,
                            valor: req.query.valor,
                            tipoPagamento: req.query.tipoPagamento,
                            gitLocal: req.query.gitLocal,
                            urlDoc: req.query.urlDoc
                        }
                    },
                    { new: true, runValidators: true }
                ).exec();

                if (updatedTask) {
                    msg = "service updated successfully";
                } else {
                    msg = "Service not found or you do not have permission to edit it.";
                    msgRole = "alert";
                }
            } catch (error) {
                console.error("Erro ao atualizar serviço:", error);
                msg = "Unable to update service.";
                msgRole = "alert";
            }
        } else {
            try {
                await task.collection.insertMany([
                    {
                        email: req.query.email,
                        company: req.query.email,
                        idtask: req.query.count,
                        dataCriacao: new Date(),
                        developer: "",
                        titleService: req.query.titleService,
                        description: typeof req.query.description === "string" && req.query.description.trim()
                            ? req.query.description
                            : "",
                        valor: req.query.valor,
                        tipoPagamento: req.query.tipoPagamento,
                        gitLocal: req.query.gitLocal,
                        urlDoc: req.query.urlDoc,
                        column: req.query.column
                    }
                ]);
                msg = "task salva";
            } catch (error) {
                console.error("Erro ao salvar serviço:", error);
                msg = "Unable to save service.";
                msgRole = "alert";
            }
        }
    }

    const tasks = await task.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    const selectedTask = req.query.selectedTaskId
        ? tasks.find(item => item._id.toString() === req.query.selectedTaskId)
        : null;
    const login = req.query.email.split("@");
    
    return {
        template: "company/task/index",
        data: {
            typeuser: req.query.typeuser,
            contractors: contractors,
            count: tasks,
            Login: login[0],
            email: req.query.email,
            senha: req.query.senha,
            msg: msg,
            msgRole: msgRole,
            selectedTask: selectedTask
        }
    };
}

/**
 * Handler para menu "fincadCont" (Pagamentos)
 * Trata pagamentos PIX e exibe os dados para transferências Bitcoin e TED.
 */
async function handlePayments(req, models, { urlEncryption, criarPagamentoPix, criarPreviaPagamentoPix, obterCotacaoBitcoin }) {
    
    if (Array.isArray(req.query.profissionalSel)) {
        req.query.profissionalSel = req.query.profissionalSel.find(Boolean) || "";
    }
    if (Array.isArray(req.query.taskservice)) {
        req.query.taskservice = req.query.taskservice.find(Boolean) || "";
    }

    const { task, profissional, contasPagamentos, contaPlataforma } = models;
    let comprovante = "";

    const tasks = await task.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    const desenvolvedoresPagamento = tasks.filter((t) => t.developer && t.column === "postRev").map((t) => t.developer);
    const profissionais = await profissional.find({ email: { $in: desenvolvedoresPagamento } }).sort({ "_id": 1 }).exec();

    // Obter o email do profissional selecionado ou a partir das tarefas/profissionais disponíveis com tarefa em postRev
    const profSel = req.query.profissionalSel
        ? profissionais.find((p) => p.email === req.query.profissionalSel || p.nome === req.query.profissionalSel)
        : null;

    const taskObj = tasks.find((t) => t.column === "postRev" && (
        (req.query.taskservice && t.titleService === req.query.taskservice) || 
        (req.query.idtask && t.idtask == req.query.idtask) ||
        (req.query.count && t.idtask == req.query.count) ||
        (req.query.id && String(t._id) === String(req.query.id))
    ));

    const tarefaPagamentoPix = tasks.find((t) =>
        t.column === "postRev" &&
        t.titleService === req.query.taskservice &&
        t.developer === req.query.profissionalSel &&
        t.tipoPagamento === "PIX"
    );
    if (tarefaPagamentoPix) {
        try {
            comprovante = JSON.stringify(await criarPagamentoPix(tarefaPagamentoPix, req.query.email));
        } catch (error) {
            const detalhesErro = error && typeof error === "object" ? error : {};
            if (process.env.NODE_ENV !== "production") {
                comprovante = JSON.stringify(criarPreviaPagamentoPix(tarefaPagamentoPix));
                console.info("Exibindo pré-visualização dos QR codes PIX; nenhum pagamento foi criado.", detalhesErro.message || detalhesErro.error || error);
            } else {
                comprovante = JSON.stringify({
                    erro: detalhesErro.message || detalhesErro.error || String(error),
                    codigo: detalhesErro.error,
                    status: detalhesErro.status,
                    detalhes: Array.isArray(detalhesErro.cause) ? detalhesErro.cause : []
                });
                console.error("Erro ao criar pagamento PIX:", comprovante);
            }
        }
    }

    const emailProfissional = profSel 
        ? profSel.email 
        : (taskObj ? taskObj.developer : "");

    const profissionalSel = emailProfissional;
    const taskservice = taskObj 
        ? taskObj.titleService 
        : (req.query.taskservice && tasks.find((t) => t.column === "postRev" && t.titleService === req.query.taskservice && (!emailProfissional || t.developer === emailProfissional))?.titleService || "");

    const tarefaSelecionada = tasks.find((t) =>
        t.column === "postRev" && t.titleService === taskservice &&
        t.developer === profissionalSel
    );
    const pixSelecionado = tarefaSelecionada && tarefaSelecionada.tipoPagamento === "PIX";
    const tipoPagamentoConta = (tarefaSelecionada && tarefaSelecionada.tipoPagamento) || (taskObj && taskObj.tipoPagamento) || req.query.tipoPagamento;
    const pagamentos = emailProfissional 
        ? await contasPagamentos.find({ email: emailProfissional, tipo: tipoPagamentoConta || { $exists: true } }).sort({ "_id": 1 }).exec()
        : [];
    const contasPlataforma = await contaPlataforma.find({
        tipo: { $in: ["PIX", "Bitcoin", "bancodeposito"] }
    }).sort({ "_id": 1 }).exec();
    const pixPlataforma = contasPlataforma.find((conta) => conta.tipo === "PIX");
    const bitcoinPlataforma = contasPlataforma.find((conta) => conta.tipo === "Bitcoin");
    const tedPlataforma = contasPlataforma.find((conta) => conta.tipo === "bancodeposito");

    let chavePix = null;
    let chavePixPlataforma = null;
    if (pixSelecionado) {
        const contaPix = pagamentos.find((pagamento) => pagamento.tipo === "PIX");
        chavePix = await gerarQrChavePix(contaPix && contaPix.chave);
        chavePixPlataforma = await gerarQrChavePix(pixPlataforma && pixPlataforma.chave);
    }

    let conversaoBitcoin = null;
    let erroConversaoBitcoin = "";
    let valorBitcoinInvalido = false;
    if (tarefaSelecionada && tarefaSelecionada.tipoPagamento === "Bitcoin") {
        const valorTexto = String(tarefaSelecionada.valor || "").trim();
        const valor = Number(valorTexto.replace(",", "."));
        const centavos = Math.round(valor * 100);
        const taxaCentavos = Math.round(centavos * 0.15);
        if (!/^\d+(?:[.,]\d{1,2})?$/.test(valorTexto) || !Number.isSafeInteger(centavos) ||
            centavos <= 0 || !Number.isSafeInteger(centavos + taxaCentavos)) {
            valorBitcoinInvalido = true;
            erroConversaoBitcoin = "Unable to convert an invalid service amount to Bitcoin.";
        } else {
            try {
                const cotacao = await obterCotacaoBitcoin();
                if (!Number.isFinite(cotacao) || cotacao <= 0) {
                    throw new Error("Cotação BTC/BRL inválida");
                }
                const servicoSatoshis = Math.round((centavos / 100) / cotacao * 100000000);
                const taxaSatoshis = Math.round((taxaCentavos / 100) / cotacao * 100000000);
                if (!Number.isSafeInteger(servicoSatoshis) || !Number.isSafeInteger(taxaSatoshis) ||
                    !Number.isSafeInteger(servicoSatoshis + taxaSatoshis) ||
                    servicoSatoshis <= 0 || (taxaCentavos > 0 && taxaSatoshis <= 0)) {
                    throw new Error("Valor convertido fora do intervalo suportado");
                }
                conversaoBitcoin = {
                    cotacao,
                    consultadaEm: new Date().toISOString(),
                    servicoReais: (centavos / 100).toFixed(2).replace(".", ","),
                    taxaReais: (taxaCentavos / 100).toFixed(2).replace(".", ","),
                    totalReais: ((centavos + taxaCentavos) / 100).toFixed(2).replace(".", ","),
                    servico: (servicoSatoshis / 100000000).toFixed(8),
                    taxa: (taxaSatoshis / 100000000).toFixed(8),
                    total: ((servicoSatoshis + taxaSatoshis) / 100000000).toFixed(8)
                };
            } catch (error) {
                console.error("Erro ao obter ou calcular a cotação Bitcoin:", error.message);
                erroConversaoBitcoin = "Bitcoin conversion is unavailable. Please try again later.";
            }
        }
    }

    if (pagamentos && pagamentos.length > 0) {
        const principal = pagamentos[0].toObject ? pagamentos[0].toObject() : pagamentos[0];
        Object.assign(pagamentos, principal, {
            conta: principal.numeroConta || principal.conta,
            titular: principal.nome || principal.titular
        });
    }

    const tasksPostRev = tasks.filter((t) => t.column === "postRev");

    return {
        template: "company/pagamento/index",
        data: {
            profissional: profissionais,
            idtask: taskObj ? taskObj.idtask : req.query.idtask,
            dadosPagamento: pagamentos,
            task: tasksPostRev,
            profissionalSel: profissionalSel,
            taskservice: taskservice,
            estadoPg: req.query.estadoPg,
            typeuser: req.query.typeuser,
            nome: req.query.nome,
            email: req.query.email,
            senha: req.query.senha,
            tipoPagamento: req.query.tipoPagamento,
            comprovante: comprovante,
            chavePix: chavePix,
            chavePixPlataforma: chavePixPlataforma,
            conversaoBitcoin: conversaoBitcoin,
            erroConversaoBitcoin: erroConversaoBitcoin,
            valorBitcoinInvalido: valorBitcoinInvalido,
            bitcoinPlataforma: {
                endereco: (bitcoinPlataforma?.enderecoBTC || "").trim(),
                rede: (bitcoinPlataforma?.redeBTC || "").trim()
            },
            tedPlataforma: {
                titular: (tedPlataforma?.nome || "").trim(),
                documento: (tedPlataforma?.documento || "").trim(),
                banco: (tedPlataforma?.banco || "").trim(),
                agencia: tedPlataforma?.agencia != null ? String(tedPlataforma.agencia).trim() : "",
                conta: (tedPlataforma?.numeroConta || "").trim(),
                tipoConta: (tedPlataforma?.tipoConta || "").trim()
            },
            encryptedParams: urlEncryption.encryptQuery({
                typeuser: req.query.typeuser,
                email: req.query.email,
                senha: req.query.senha,
                menu: 'fincadCont',
                profissionalSel: profissionalSel || '',
                taskservice: taskservice || ''
            })
        }
    };
}

/**
 * Handler para menu "historico"
 * Exibe histórico de serviços contratados
 */
async function handleHistorico(req, models, { urlEncryption, salvarLancamentoContabilidade }) {
    const { task, profissional, contratante, avaliar, contabilidade } = models;

    if (req.query.enviaNota == "Enviar Avaliação" || req.query.enviaNota == "Submit Review") {
        console.log("salvar avaliação");
        if (!req.query.profissionalSel || !["1", "2", "3", "4", "5"].includes(String(req.query.nota))) {
            return {
                error: "Selecione um profissional e uma nota para avaliar.",
                statusCode: 400
            };
        }

        try {
            const servicoAvaliado = await task.findOne({
                email: req.query.email,
                developer: req.query.profissionalSel
            });
            
            if (!servicoAvaliado) {
                return {
                    error: "O profissional selecionado não foi contratado por este contratante.",
                    statusCode: 400
                };
            }

            await avaliar.collection.insertOne({
                contato: req.query.email,
                developer: req.query.profissionalSel,
                autor: "contratante",
                comentario: req.query.comentarioProf,
                nota: req.query.nota
            });

            const historicoQuery = urlEncryption.encryptQuery({
                typeuser: req.query.typeuser,
                email: req.query.email,
                senha: req.query.senha,
                menu: "historico"
            });

            return {
                redirect: `/?${queryParameter}=${historicoQuery}`
            };
        } catch (error) {
            console.error("Erro ao salvar avaliação do profissional:", error.message);
            return {
                error: "Não foi possível salvar a avaliação.",
                statusCode: 500
            };
        }
    }

    const tasks = await task.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    
    if (!Array.isArray(tasks)) {
        return {
            error: "Erro ao buscar serviços do histórico",
            statusCode: 500
        };
    }

    const emailsProfissionais = [...new Set(
        tasks.map((service) => service.developer).filter(Boolean)
    )];

    const profissionais = await profissional.find({ email: { $in: emailsProfissionais } }).sort({ "_id": 1 }).exec();
    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    const contabilidades = await contabilidade.find({ contato: { $in: emailsProfissionais } }).sort({ ano: -1, _id: -1 }).exec();
    const avaliacoes = await avaliar.find({ contato: req.query.email, autor: { $ne: "contratante" } }).sort({ "_id": -1 }).exec();

    return {
        template: "company/historico/index",
        data: {
            typeuser: req.query.typeuser,
            email: req.query.email,
            senha: req.query.senha,
            profissionais: profissionais,
            contratante: contractors,
            contabilidade: contabilidades,
            avaliacoesContratante: avaliacoes,
            task: tasks
        }
    };
}

/**
 * Handler para menu "fichaCont" e cadastro do contractor
 */
async function handleFichaCont(req) {
    return {
        template: "company/cadastroCont/index",
        data: {
            typeuser: req.query.typeuser,
            email: req.query.email,
            ficha: {
                nome: req.query.nome,
                endereco: req.query.endereco,
                cidade: req.query.cidade,
                estado: req.query.estado,
                cep: req.query.cep,
                pais: req.query.pais,
                cpf_cnpj: req.query.cpf_cnpj,
                email: req.query.email,
                senha: req.query.senha
            },
            senha: req.query.senha,
            senha2: req.query.senha2,
            seletor: req.query.seletor
        }
    };
}

/**
 * Handler para menu "concluidos"
 * Tarefas concluídas com comprovantes
 */
async function handleConcluidos(req, models, { salvarLancamentoContabilidade }) {
    const { task, contratante, profissional } = models;

    if (req.query.taskServ == "altera") {
        try {
            const idtaskTexto = String(req.query.count || "").trim();
            const idtaskNumero = Number(idtaskTexto);
            const idsTask = Number.isFinite(idtaskNumero)
                ? [idtaskTexto, idtaskNumero]
                : [idtaskTexto];

            const filtro = req.query.id
                ? { _id: req.query.id }
                : { email: req.query.email, idtask: { $in: idsTask } };

            const updateFields = {};

            const apenasProfissional = req.query.contabilidade === "comprovante" ||
                (req.query.comprovante !== undefined && req.query.comprovantePlataforma === undefined);
            const apenasPlataforma = req.query.contabilidade === "comprovantePlataforma" ||
                (req.query.comprovantePlataforma !== undefined && req.query.comprovante === undefined);

            if (apenasProfissional) {
                if (req.query.comprovante !== undefined) {
                    updateFields.comprovante = req.query.comprovante;
                }
            } else if (apenasPlataforma) {
                if (req.query.comprovantePlataforma !== undefined) {
                    updateFields.comprovantePlataforma = req.query.comprovantePlataforma;
                }
            } else {
                if (req.query.comprovante !== undefined) {
                    updateFields.comprovante = req.query.comprovante;
                }
                if (req.query.comprovantePlataforma !== undefined) {
                    updateFields.comprovantePlataforma = req.query.comprovantePlataforma;
                }
            }

            const servicoAtualizado = await task.findOneAndUpdate(filtro, {
                $set: updateFields
            }, { new: true }).exec();
            if (!servicoAtualizado) {
                return { error: "Serviço não encontrado para salvar os comprovantes.", statusCode: 404 };
            }

            await task.updateOne({
                _id: servicoAtualizado._id,
                column: "postRev",
                comprovante: { $type: "string", $regex: /\S/ },
                comprovantePlataforma: { $type: "string", $regex: /\S/ }
            }, { $set: { column: "postEnd" } }).exec();
        } catch (e) {
            console.error("Erro ao salvar comprovantes ou concluir serviço:", e.message);
            return { error: "Não foi possível salvar os comprovantes ou concluir o serviço.", statusCode: 500 };
        }
    }

    if (req.query.contabilidade == "comprovante") {
        try {
            const idtaskTexto = String(req.query.count || "").trim();
            const idtaskNumero = Number(idtaskTexto);
            const idsTask = Number.isFinite(idtaskNumero)
                ? [idtaskTexto, idtaskNumero]
                : [idtaskTexto];
            const servico = req.query.id
                ? await task.findById(req.query.id).exec()
                : await task.findOne({
                    email: req.query.email,
                    idtask: { $in: idsTask },
                    developer: req.query.developer
                }).exec();

            if (!servico) {
                return {
                    error: "Serviço não encontrado para contabilizar o pagamento.",
                    statusCode: 404
                };
            }

            const dataAtual = new Date();
            const dataLancamento = {
                ano: String(dataAtual.getFullYear()),
                mes: String(dataAtual.getMonth() + 1),
                dia: String(dataAtual.getDate())
            };

            await salvarLancamentoContabilidade({
                ...dataLancamento,
                contato: req.query.developer,
                tipo: "rendaProfissional",
                servico: servico,
                valor: servico.valor
            });
        } catch (error) {
            console.error("Erro ao contabilizar pagamento do profissional:", error.message);
            return {
                error: "Não foi possível atualizar os gastos anuais.",
                statusCode: 500
            };
        }
    }

    if (req.query.contabilidade == "comprovantePlataforma") {
        try {
            const idtaskTexto = String(req.query.count || "").trim();
            const idtaskNumero = Number(idtaskTexto);
            const idsTask = Number.isFinite(idtaskNumero)
                ? [idtaskTexto, idtaskNumero]
                : [idtaskTexto];
            const servico = req.query.id
                ? await task.findById(req.query.id).exec()
                : await task.findOne({
                    email: req.query.email,
                    idtask: { $in: idsTask }
                }).exec();

            if (!servico) {
                return {
                    error: "Serviço não encontrado para contabilizar a taxa da plataforma.",
                    statusCode: 404
                };
            }

            const valorTexto = String(servico.valor || "").trim();
            const valorServico = Number(valorTexto.includes(",")
                ? valorTexto.replace(/\./g, "").replace(",", ".")
                : valorTexto);

            if (!Number.isFinite(valorServico)) {
                return {
                    error: "O valor do serviço não é válido para contabilizar a taxa.",
                    statusCode: 400
                };
            }

            const dataAtual = new Date();
            await salvarLancamentoContabilidade({
                contato: req.query.email,
                tipo: "despesaPlataforma",
                servico: servico,
                ano: String(dataAtual.getFullYear()),
                mes: String(dataAtual.getMonth() + 1),
                dia: String(dataAtual.getDate()),
                valor: (valorServico * 0.15).toFixed(2)
            });
        } catch (error) {
            console.error("Erro ao contabilizar taxa da plataforma:", error.message);
            return {
                error: "Não foi possível atualizar os gastos anuais.",
                statusCode: 500
            };
        }
    }

    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    const tasks = await task.find({ email: req.query.email }).sort({ "_id": 1 }).exec();

    const emailsProfissionais = [...new Set(
        tasks.map((service) => service.developer).filter(Boolean)
    )];
    const profissionais = await profissional.find({ email: { $in: emailsProfissionais } }).sort({ "_id": 1 }).exec();

    return {
        template: "company/concluidos/index",
        data: {
            typeuser: req.query.typeuser,
            task: tasks,
            contratante: contractors,
            profissionais: profissionais,
            email: req.query.email,
            senha: req.query.senha
        }
    };
}

/**
 * Handler para menu "chatC"
 * Chat entre contractor e professional
 */
async function handleChatC(req, models) {
    const { chatmensagem, contratante, task } = models;

    if (req.query.conversa == "Send") {
        try {
            await chatmensagem.collection.insertMany([
                {
                    remetente: req.query.email,
                    destinatario: req.query.usuario,
                    mensagem: req.query.mensagem
                }
            ]);
            console.log("mensagem salva");
        } catch (e) {
            console.log(e.error);
        }
    }

    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();
    const mensagens = await chatmensagem.find({}).sort({ "_id": 1 }).exec();
    const tasks = await task.find({ email: req.query.email }).sort({ "_id": 1 }).exec();

    return {
        template: "chat/index",
        data: {
            task: tasks,
            chatmensagem: mensagens,
            mensagem: req.query.mensagem,
            remetente: req.query.email,
            usuario: req.query.usuario,
            typeuser: req.query.typeuser,
            email: req.query.email,
            senha: req.query.senha
        }
    };
}

/**
 * Handler para menu "ProdutosCaju"
 */
async function handleProdutosCaju(req, models) {
    const { contratante } = models;
    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();

    return {
        template: "company/caju/index",
        data: {
            typeuser: req.query.typeuser,
            email: req.query.email,
            senha: req.query.senha,
            contratante: contractors
        }
    };
}

/**
 * Handler para menu "fichaCad"
 * Cadastro completo do contractor
 */
async function handleFichaCad(req, models) {
    const { contratante } = models;
    let mensagem = "";

    if (req.query.alteraContractor == "Alterar") {
        try {
            await contratante.collection.updateOne({
                email: req.query.email
            }, {
                $set: {
                    nome: req.query.nome,
                    endereco: req.query.endereco,
                    cidade: req.query.cidade,
                    estado: req.query.estado,
                    cep: req.query.cep,
                    pais: req.query.pais,
                    cpf_cnpj: req.query.cpf_cnpj,
                    email: req.query.email,
                    senha: req.query.senha
                }
            });
            mensagem = "contratante alterado";
        } catch (e) {
            console.log("Erro: " + e.message);
        }
    }

    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();

    return {
        template: "company/fichaCad/index",
        data: {
            typeuser: "contractor",
            logado: "",
            email: contractors[0]?.email || req.query.email,
            senha: req.query.senha,
            contratante: contractors,
            senha2: req.query.senha2,
            produto: contractors[0]?.produto,
            mensagem: mensagem,
            tipoPagamento: req.query.tipoPagamento
        }
    };
}

/**
 * Handler para menu "profissionais"
 * Exibe lista de profissionais para avaliação
 */
async function handleProfissionais(req, models) {
    const { task, profissional } = models;
    
    // Get all tasks for the contractor to find which professionals worked with them
    const tasks = await task.find({ email: req.query.email }).exec();
    
    // Extract unique professional emails from tasks
    const professionalEmails = [...new Set(
        tasks.map((t) => t.developer).filter(Boolean)
    )];
    
    // Get professional data
    const profissionais = await profissional.find({ email: { $in: professionalEmails } }).exec();
    
    return {
        template: "company/avaliacao/index",
        data: {
            typeuser: req.query.typeuser,
            email: req.query.email,
            senha: req.query.senha,
            profissionais: profissionais
        }
    };
}

/**
 * Handler para menu "bug"
 * Relatório de bugs
 */
async function handleBug(req, models) {
    const { bug, contratante } = models;
    const mensagemBug = req.query.bugReport === "Submit Bug Report" ? "Bug reported." : null;

    if (mensagemBug) {
        try {
            await bug.collection.insertMany([
                {
                    email: req.query.email,
                    titleService: req.query.bug,
                    description: req.query.bugDescription
                }
            ]);
            console.log("bug reportado");
        } catch (e) {
            console.log(e.error);
        }
    }

    const contractors = await contratante.find({ email: req.query.email }).sort({ "_id": 1 }).exec();

    return {
        template: "bug/index",
        data: {
            typeuser: req.query.typeuser,
            email: req.query.email,
            senha: req.query.senha,
            mensagemBug: mensagemBug,
            contratante: contractors
        }
    };
}

/**
 * Handler principal para o menu de contractor
 * Distribui para os handlers específicos
 */
async function handleCompanyMenu(req, models, dependencies) {
    const menuHandlers = {
        "createTask": () => handleCreateTask(req, models),
        "fincadCont": () => handlePayments(req, models, dependencies),
        "historico": () => handleHistorico(req, models, dependencies),
        "fichaCont": () => handleFichaCont(req),
        "concluidos": () => handleConcluidos(req, models, dependencies),
        "chatC": () => handleChatC(req, models),
        "ProdutosCaju": () => handleProdutosCaju(req, models),
        "fichaCad": () => handleFichaCad(req, models),
        "profissionais": () => handleProfissionais(req, models),
        "bug": () => handleBug(req, models)
    };

    const menu = req.query.menu;
    const handler = menuHandlers[menu];

    if (!handler) {
        return null;
    }

    return await handler();
}

module.exports = {
    handleCompanyMenu,
    handleCreateTask,
    handlePayments,
    handleHistorico,
    handleFichaCont,
    handleConcluidos,
    handleChatC,
    handleProdutosCaju,
    handleFichaCad,
    handleProfissionais,
    handleBug
};
