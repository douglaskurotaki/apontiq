import type { Messages } from "./en.ts";
import { formatTime } from "./format.ts";
import { plural } from "./plural.ts";

const GIVE_UP = "ou use `--no-classify` para seguir só com o fechamento mecânico.";

export const ptBR: Messages = {
  cli: {
    help: (commands) => `apontiq: o review que aprende e fecha

Uso:
  apontiq <comando> [opções]

Comandos:
${commands}

  apontiq <comando> --help   ajuda de um comando
  apontiq --version          mostra a versão

GitHub: usa GH_TOKEN, GITHUB_TOKEN ou o login do \`gh\`.
Cache: ~/.cache/apontiq/<dono>/<nome> (fora do repositório).
Configuração opcional: .apontiq.json na raiz do repositório.
Idioma: pt-BR com locale pt*, senão inglês (APONTIQ_LANG, LC_ALL, LC_MESSAGES, LANG).
`,
    unknownCommand: (name) => `comando desconhecido "${name}". Veja apontiq --help.`,
    seeCommandHelp: (command) => `Veja apontiq ${command} --help.`,
    unknownOption: (option) => `Opção desconhecida: ${option}.`,
    optionTakesNoValue: (option) => `A opção ${option} não recebe valor.`,
    optionNeedsValue: (option) => `A opção ${option} precisa de um valor.`,
    unexpectedArgument: (value) => `Argumento inesperado: ${value}.`,
  },
  config: {
    notAnObject: (file) => `${file} precisa ser um objeto JSON.`,
    notJson: (file) => `${file} não é um JSON válido.`,
    invalid: (file, problems) => `${file} inválido: ${problems.join("; ")}.`,
    unknownKey: (key) => `chave desconhecida "${key}"`,
    mustBeObject: (key) => `"${key}" precisa ser um objeto`,
    mustBeOneOf: (key, values) => `"${key}" precisa ser ${values.map((value) => `"${value}"`).join(" ou ")}`,
    mustBeString: (key) => `"${key}" precisa ser um texto`,
    mustBeThemeList: (key) => `"${key}" precisa ser uma lista de temas`,
    unknownTheme: (key, theme) => `tema desconhecido em "${key}": ${theme}`,
    invalidWindow: (key) => `"${key}" inválido: use 90d, 6w, 6m ou AAAA-MM-DD`,
    mustBePositiveNumber: (key) => `"${key}" precisa ser um número positivo`,
    mustBePositiveInteger: (key) => `"${key}" precisa ser um inteiro positivo`,
  },
  flags: {
    positiveInteger: (flag) => `${flag} precisa ser um inteiro positivo.`,
    invalidWindow: (flag, value) => `${flag} inválido: "${value}". Use 90d, 6w, 6m, 1y ou AAAA-MM-DD.`,
    oneOf: (flag, values, value) => `${flag} precisa ser ${values.join(" ou ")}, recebi "${value}".`,
    invalidPullRequest: (value) => `Número de PR inválido: "${value}".`,
    noOpenPullRequest: (branch, next) => `Nenhum PR aberto para a branch "${branch}". ${next}`,
    passPullRequest: "Passe o número do PR.",
  },
  git: {
    detachedHead: "HEAD destacado: passe o número do PR.",
  },
  github: {
    noToken: "Sem token do GitHub. Defina GH_TOKEN ou rode `gh auth login`.",
    invalidToken: "Token do GitHub inválido ou expirado (401).",
    answered: (status) => `GitHub respondeu ${status}`,
    answeredWith: (status, body) => `GitHub respondeu ${status}: ${body}`,
    noData: "Resposta do GitHub sem dados.",
    failed: "Falha ao consultar o GitHub.",
    rateLimited: (reset) => `O GitHub recusou a consulta por limite da API. ${reset} Rode o comando de novo depois disso.`,
    resetsAt: (at) => `O limite volta às ${formatTime(at, "pt-BR")}.`,
    resetsWithinAnHour: "O limite costuma voltar em até uma hora.",
    invalidRepo: (value) => `Repositório inválido: "${value}". Use dono/nome.`,
    dotsInRepo: (value) => `Repositório inválido: "${value}". Dono e nome não podem ser "." ou "..".`,
    noOrigin: "Não achei o remote `origin`. Rode dentro de um repositório do GitHub ou passe --repo dono/nome.",
    originNotOnGitHub: (url) => `O remote origin não é do GitHub: ${url}. Passe --repo dono/nome.`,
    repoNotFound: (repo) => `Repositório não encontrado ou sem acesso: ${repo}`,
    pullRequestNotFound: (number, repo) => `PR #${number} não encontrado em ${repo}.`,
    threadsStopped: (number) => `O GitHub parou de devolver as threads do PR #${number}.`,
    commentsStopped: (thread) => `O GitHub parou de devolver os comentários da thread ${thread}.`,
    commitsStopped: (number) => `O GitHub parou de devolver os commits do PR #${number}.`,
  },
  classifier: {
    classifying: (threads, batches, classifier) => `Classificando ${threads} threads em ${batches} lote(s) com ${classifier}…`,
    processed: (done, total) => `${done}/${total} threads processadas`,
    batchFailed: (batch, error) => `lote ${batch} falhou e fica para a próxima execução: ${error}`,
    batchesFailed: (batches) => `${batches} lote(s) falharam. Rode de novo para tentar só o que faltou.`,
    cacheNotSaved: (error) => `não consegui gravar o cache de classificação; a próxima gravação tenta de novo: ${error}`,
    linkingRules: (rules, classifier) => `Ligando ${rules} regras do time a temas com ${classifier}…`,
    rulesProgress: (done, total) => `Regras: ${done}/${total}`,
    ruleBatchFailed: (error) => `lote de regras falhou e fica para a próxima execução: ${error}`,
    notInstalled: {
      claude: "Não achei o `claude` no PATH. Instale o Claude Code e rode `claude` uma vez para entrar com a sua conta.",
      codex: "Não achei o `codex` no PATH. Instale o Codex CLI e rode `codex login` para entrar com a sua conta do ChatGPT.",
    },
    exited: (tool, code, detail) => `${tool} terminou com código ${code}: ${detail || "sem saída"}`,
    failed: (tool, subtype, detail) => `${tool} falhou (${subtype ?? "erro"}): ${detail}`,
    invalidJson: (tool, detail) => `${tool} não devolveu um JSON válido: ${detail || "sem saída"}`,
    signInFailed: (tool, auth, line, next) =>
      `O classificador não conseguiu entrar: ${tool} ${auth === "api-key" ? "recusou a credencial do ambiente" : "sem login válido"} (${line}). ${next}`,
    signInNextStep: {
      claude: {
        subscription: `Rode \`claude\` para entrar com a sua assinatura, ${GIVE_UP}`,
        "api-key": `Confira a \`ANTHROPIC_API_KEY\` (ou as credenciais da nuvem), ${GIVE_UP}`,
      },
      codex: {
        subscription: `Rode \`codex login\` para entrar com a sua conta do ChatGPT, ${GIVE_UP}`,
        "api-key": `Confira a \`CODEX_API_KEY\` ou a \`OPENAI_API_KEY\`, ${GIVE_UP}`,
      },
    },
    missingCredential: {
      claude:
        "A classificação por chave de API não achou credencial no ambiente: defina a `ANTHROPIC_API_KEY` " +
        "(ou `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` ou `CLAUDE_CODE_USE_FOUNDRY` com as credenciais da nuvem), " +
        "ou use `--classifier-auth subscription` para classificar pela assinatura.",
      codex:
        "A classificação por chave de API não achou credencial no ambiente: defina a `CODEX_API_KEY` ou a `OPENAI_API_KEY`, " +
        "ou use `--classifier-auth subscription` para classificar pela assinatura.",
    },
  },
  commands: {
    scan: {
      summary: "diagnóstico de review a partir dos PRs mergeados",
      help: `apontiq scan: diagnóstico de review a partir dos PRs mergeados

Lê os PRs mergeados e as threads de review pela API do GitHub, classifica
cada thread por tema com o seu Claude Code (claude -p) ou Codex (codex exec), na sua assinatura,
e imprime o relatório: fechamento dos achados, Placar dos revisores (o
quanto cada bot, os colegas e o autor do PR são ouvidos), temas e review
previsto por caminho. Dentro de um clone local do repositório, a seção
Regras do time lê o histórico git do CLAUDE.md, do AGENTS.md e das
skills e mostra, por regra, a fatia do tema antes e depois de ela entrar.

Os PRs lidos ficam no cache, página a página. O scan seguinte busca só os
PRs mergeados ou atualizados depois do anterior, e os mais antigos que
ainda faltam na janela. Se o limite da API do GitHub parar o scan, rodar o
mesmo comando de novo continua de onde parou.

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --since <janela>     90d, 6w, 6m, 1y ou AAAA-MM-DD (padrão: 6m)
  --max-prs <n>        usa só os n PRs mais novos da janela
  --refresh            ignora os PRs do cache e lê a janela de novo no GitHub
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --classifier-auth <modo>
                       subscription ou api-key (padrão: .apontiq.json ou
                       subscription); api-key classifica com a chave do ambiente
                       (ANTHROPIC_API_KEY, Bedrock ou Vertex; no codex,
                       CODEX_API_KEY ou OPENAI_API_KEY)
  --batch-size <n>     threads por chamada ao classificador (padrão: 30)
  --concurrency <n>    chamadas em paralelo (padrão: 2)
  --reclassify         classifica de novo, mesmo o que já está no cache
  --no-classify        só busca e mede o fechamento, sem chamar o classificador
  --json               relatório em JSON no lugar de markdown
  --out <arquivo>      grava o relatório no arquivo em vez de imprimir
`,
    },
    preflight: {
      summary: "review previsto para o diff local, antes de abrir o PR",
      help: `apontiq preflight: review previsto para o diff local, antes de abrir o PR

Lê os arquivos que a branch atual muda em relação à base (commits, mudanças
não commitadas e arquivos novos) e cruza os caminhos com o histórico de
review do cache do \`apontiq scan\`. Imprime um brief para o agente do dev
(Claude Code, Codex): os temas que costumam ser apontados nesses caminhos, a
probabilidade histórica e exemplos de comentários passados.

Quando o diretório é um clone do repositório, liga cada tema previsto às
Regras do time (CLAUDE.md, AGENTS.md, skills) que o \`apontiq scan\` já
classificou naquele tema.

Também mostra as Regras do time em vigor cujo texto cita um caminho do diff
(arquivo, diretório ou nome de arquivo), mesmo sem tema previsto, e conta as
demais.

Não chama LLM nem a rede, a não ser com --run. Cada execução fica
registrada no cache do repositório, para medir depois se os temas previstos
apareceram no review.

  --repo <dono/nome>   repositório do cache (padrão: remote origin do diretório atual)
  --base <ref>         base do diff (padrão: branch padrão do origin, ou origin/main)
  --window <janela>    histórico considerado: 90d, 6w, 6m, 1y ou AAAA-MM-DD
                       (padrão: .apontiq.json ou 90d)
  --json               brief em JSON no lugar de markdown
  --run [claude|codex] entrega o brief ao agente (claude -p ou codex exec), que
                       só edita os arquivos; commit, push e o PR ficam com você
                       (padrão do agente: run.agent do .apontiq.json, ou claude)
`,
    },
    status: {
      summary: "achados e fechamento de um PR, em geral aberto",
      help: `apontiq status: achados e fechamento de um PR

Lê as threads de review do PR e mostra o estado de cada achado (pendente,
corrigido, recusado, resolvido sem registro, alterado sem registro), com
tema, marca de grave, link da thread e duplicatas agrupadas. Pendentes
primeiro, graves no topo. Usa o mesmo classificador e o mesmo cache do
scan: só threads novas chamam o classificador.

  apontiq status [PR]  número do PR (padrão: PR aberto da branch atual)

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --classifier-auth <modo>
                       subscription ou api-key (padrão: .apontiq.json ou
                       subscription); api-key classifica com a chave do ambiente
                       (ANTHROPIC_API_KEY, Bedrock ou Vertex; no codex,
                       CODEX_API_KEY ou OPENAI_API_KEY)
  --no-classify        só o fechamento mecânico e o cache, sem chamar o classificador
  --json               saída em JSON (formato estável, schemaVersion 2)
  --post               publica o commit status apontiq/fechamento no head do PR
                       (failure com algum grave pendente ou thread que o classificador
                       deixou sem tema, senão success); só PR aberto
  --dry-run            com --post, mostra o que seria publicado sem publicar
`,
    },
    resolve: {
      summary: "brief com todos os achados pendentes de um PR",
      help: `apontiq resolve: brief com os achados pendentes de um PR

Escreve, para o agente do dev (Claude Code, Codex), todos os achados do PR que
ainda pedem decisão: duplicatas viram um item só, agrupados por arquivo, graves
primeiro, cada um com tema, local, link da thread e o texto do comentário. O
brief manda o agente avaliar tudo antes de mexer, corrigir o que aceitar num
passe só, fazer commit e push, e registrar cada decisão com \`apontiq reply\`.
Não resolve threads. Um PR mergeado não tem o que resolver.

  apontiq resolve [PR]  número do PR (padrão: PR aberto da branch atual)

  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --classifier <nome>  claude ou codex (padrão: .apontiq.json ou claude)
  --model <modelo>     haiku, sonnet, opus... no claude (padrão: sonnet);
                       no codex é opcional (padrão: o do próprio codex)
  --classifier-auth <modo>
                       subscription ou api-key (padrão: .apontiq.json ou
                       subscription); api-key classifica com a chave do ambiente
                       (ANTHROPIC_API_KEY, Bedrock ou Vertex; no codex,
                       CODEX_API_KEY ou OPENAI_API_KEY)
  --no-classify        só o fechamento mecânico e o cache, sem chamar o classificador
  --json               saída em JSON (formato estável, schemaVersion 2)
  --run [claude|codex] entrega o brief ao agente (claude -p ou codex exec), que
                       só edita os arquivos; commit, push e os \`apontiq reply\`
                       ficam com você, e o comando imprime os próximos passos
                       (padrão do agente: run.agent do .apontiq.json, ou claude);
                       o agente roda pela assinatura e nunca recebe chave de API,
                       nem com --classifier-auth api-key
`,
    },
    reply: {
      summary: "registra a decisão (SHA ou recusa) na thread de um achado",
      help: `apontiq reply: registra a decisão sobre um achado na thread do PR

Responde na thread, com a sua conta, de um jeito que o status reconhece:
com --sha o achado vira corrigido, com --refuse vira recusado. Nunca
resolve a thread. O SHA só fecha o achado quando a sua conta é a autora
do PR ou do commit citado; se não for, o comando avisa antes de responder.

  apontiq reply <id> --sha <sha>
  apontiq reply <id> --refuse "<motivo>"

  <id>                 id que o status mostra (a-f750f21; aceita também sem o a-),
                       ou o id completo da thread
  --sha <sha>          commit do PR que corrige o achado (7 a 40 caracteres)
  --refuse <motivo>    por que você não vai aplicar
  --message <texto>    texto extra depois da frase padrão
  --pr <n>             número do PR (padrão: PR aberto da branch atual)
  --repo <dono/nome>   repositório (padrão: remote origin do diretório atual)
  --force              responde mesmo numa thread que já está corrigida ou recusada
                       (sem --force, o comando avisa e para)
  --dry-run            mostra a resposta, o alvo e o aviso, sem publicar
`,
    },
    init: {
      summary: "prepara o repositório: .apontiq.json, skill do Claude Code e bloco no AGENTS.md",
      help: `apontiq init: prepara o repositório para os agentes do dev

Na raiz do repositório git (funciona de qualquer subpasta):

  .apontiq.json                     configuração com os padrões; nunca sobrescreve
                                    um arquivo existente
  .claude/skills/apontiq/SKILL.md   skill do Claude Code: quando rodar preflight,
                                    resolve e reply; uma skill existente com outro
                                    conteúdo só é sobrescrita com --force
  AGENTS.md                         o mesmo fluxo para o Codex e outros agentes,
                                    num bloco entre <!-- apontiq:start --> e
                                    <!-- apontiq:end -->; o resto do arquivo fica
                                    como está

Rodar de novo atualiza só o bloco do AGENTS.md. A saída diz, para cada
arquivo, se foi criado, atualizado, pulado ou ficou sem mudança.

  --force     sobrescreve a skill com a versão padrão
  --dry-run   mostra o que mudaria, sem gravar nada
`,
    },
  },
  scan: {
    fetching: (repo, since) => `Buscando PRs mergeados de ${repo} criados desde ${since}…`,
    cachedInWindow: (prs) =>
      `${plural(prs, "PR", "PRs")} da janela ${prs === 1 ? "já está" : "já estão"} no cache; o scan busca só o que mudou ou faltou.`,
    readSinceLastScan: (prs) => `${plural(prs, "PR", "PRs")} ${prs === 1 ? "lido" : "lidos"} (mergeados ou atualizados desde o último scan)`,
    readBack: (prs, oldest) => `${plural(prs, "PR", "PRs")} ${prs === 1 ? "lido" : "lidos"} (mais antigo: ${oldest})`,
    teamRulesFound: (found, repo, inWindow) =>
      `Regras do time: ${found} encontradas no histórico de ${repo}${inWindow === null ? "" : `, ${inWindow} em vigor na janela do scan`}.`,
    reportWritten: (file) => `Relatório gravado em ${file}`,
    rateLimited: (repo, cached, reset, refresh) => {
      const cache =
        refresh === "unsaved"
          ? "O `--refresh` não chegou a salvar nenhuma página."
          : cached === 0
            ? `Nenhum PR de ${repo} está no cache ainda.`
            : `${plural(cached, "PR", "PRs")} de ${repo} ${cached === 1 ? "já está" : "já estão"} no cache.`;
      const stop = `O GitHub recusou a consulta por limite da API. ${cache} ${reset}`;
      if (refresh === "unsaved") return `${stop} Depois disso, rode o mesmo comando de novo, com o \`--refresh\`.`;
      return `${stop} Depois disso, ${refresh === "saved" ? "rode o mesmo comando sem `--refresh`" : "rode o mesmo comando de novo"}: o scan continua de onde parou.`;
    },
  },
  report: {
    closureLabel: {
      corrigido: "Corrigido",
      recusado: "Recusado",
      resolvido_sem_registro: "Resolvido sem registro",
      alterado_sem_registro: "Alterado sem registro",
      ignorado: "Ignorado",
    },
    kindLabel: { bot: "Bot", peer: "Colega", self: "Autor do PR (self-review)" },
    label: {
      prs: "PRs",
      threads: "Threads",
      classified: "Classificadas",
      total: "Total",
      reviewer: "Revisor",
      findings: "Achados",
      theme: "Tema",
      ignoredThreads: "Ignoradas",
      path: "Caminho",
      pathThreads: "Threads no caminho",
      pathShare: "% no caminho",
      lift: "Lift",
      paths: "Caminhos",
    },
    andMore: (count) => ` e mais ${count}`,
    summary: {
      title: (repo) => `Diagnóstico de review: ${repo}`,
      window: (since, until) => `PRs mergeados criados de ${since} a ${until}.`,
      prs: (prs, withThreads) => `${prs} (${withThreads} com threads de review)`,
      classified: (classified, classifiers) => (classifiers.length > 0 ? `${classified}, com ${classifiers.join(", ")}` : String(classified)),
      truncated: (prs) =>
        `${plural(prs, "PR tinha", "PRs tinham")} mais threads, comentários ou commits do que o scan lê ` +
        "(100 threads, 20 comentários por thread e os 100 últimos commits por PR): os números desses PRs podem estar incompletos. " +
        "Para um PR só, `apontiq status` lê tudo.",
    },
    closure: {
      heading: "Fechamento",
      intro: "Estado de cada achado no merge. **Ignorado**: nenhuma resposta com decisão, thread não resolvida e código intocado.",
      unclassified: (threads) => `${threads} threads sem classificação: nas que têm resposta sem SHA, o estado vem só das flags resolvida/desatualizada.`,
      noThreads: "Nenhuma thread de review nos PRs desta janela: não há temas para mostrar. Aumente `--since` ou `--max-prs`.",
    },
    graveIgnored: {
      summary: (ignored, grave, share) => `**Achados graves ignorados:** ${ignored} de ${grave} (${share})`,
      inPrs: (prs, links) => `, em ${plural(prs, "PR", "PRs")}: ${links}.`,
    },
    scorecard: {
      heading: "Placar dos revisores",
      intro:
        "Quanto cada revisor é ouvido. Cada bot tem uma linha, pelo login; as pessoas ficam em dois grupos, colegas e autor do PR, sem nome. " +
        "Respostas de bots, do próprio revisor ou de outro, não contam como resposta de ninguém, por isso as fatias de um bot podem diferir da linha Bot do Fechamento.",
      legend:
        "**Resolvido, linha alterada**: thread resolvida e com a linha já mudada, provável correção. **Resolvido, sem mudança**: resolvida com a linha intacta, provável dispensa. " +
        "**Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro: é um sinal, não prova, porque a linha pode ter mudado por outro motivo.",
      legendGrave: "**Tema grave**: fatia dos achados classificados que caiu em tema grave. **Graves ignorados**: fatia dos graves que chegou ao merge sem decisão.",
      groupLabel: { bot: "Bot", peer: "Colegas", self: "Autor do PR (self-review)" },
      resolvedChangedLine: "Resolvido, linha alterada",
      resolvedUnchanged: "Resolvido, sem mudança",
      changedCode: "Mudou o código",
      graveTheme: "Tema grave",
      graveIgnored: "Graves ignorados",
      graveNote: "A fatia em tema grave e a de graves ignorados dependem do classificador.",
    },
    themes: {
      noClassification: "Sem classificação: rode sem `--no-classify` para ver temas e o review previsto por caminho.",
      heading: "Temas",
      grave: (theme) => `${theme} (grave)`,
      newLabels: (labels) => `Rótulos novos sugeridos: ${labels}.`,
    },
    priors: {
      heading: "Review previsto por caminho",
      none: "Nenhum caminho com volume suficiente: precisa de pelo menos 10 threads no caminho e 3 do mesmo tema.",
      intro: "Temas que aparecem pelo menos 2× mais num caminho do que no repositório todo.",
    },
    teamRules: {
      heading: "Regras do time",
      noLocalClone: (repo) => `As Regras do time vêm do histórico git do CLAUDE.md, do AGENTS.md e das skills: rode o scan dentro de um clone local de ${repo}.`,
      historyUnreadable: (root, error) => `Não consegui ler o histórico git das regras em ${root}: ${error}`,
      none: "Nenhuma regra encontrada no histórico do CLAUDE.md, do AGENTS.md ou das skills (`.claude/skills/**/SKILL.md`).",
      summary: (rules, removed, withTheme, withoutTheme) =>
        `Regras adicionadas ao CLAUDE.md, ao AGENTS.md e às skills, lidas do histórico git: ${plural(rules, "regra", "regras")}` +
        `${removed > 0 ? ` (${removed} ${removed === 1 ? "removida" : "removidas"} depois)` : ""}, ` +
        `${withTheme} ${withTheme === 1 ? "ligada" : "ligadas"} a um tema.` +
        (withoutTheme > 0
          ? ` ${plural(withoutTheme, "regra em vigor na janela sem tema", "regras em vigor na janela sem tema")}: rode sem \`--no-classify\`.`
          : ""),
      deletedFile: (file, removedOn, rules) => `${file} removido em ${removedOn}: ${plural(rules, "regra", "regras")}`,
      method: (windowDays, minThreads) =>
        `Para cada regra, a fatia do tema entre as threads classificadas nos ${windowDays} dias antes e depois da data em que ela entrou. ` +
        `As duas janelas têm o mesmo tamanho e ficam dentro do período do scan. Só aparecem regras com pelo menos ${minThreads} threads classificadas em cada janela. ` +
        "A diferença não prova que a regra causou a mudança.",
      notEnoughData: (minThreads) =>
        `Nenhuma regra com dados suficientes: cada janela precisa de pelo menos ${minThreads} threads classificadas. Aumente o período com \`--since\`.`,
      effect: (rule) =>
        `A regra "${rule.text}" entrou em ${rule.addedOn} (${rule.file}, ${rule.sha}${rule.removedOn ? `, removida em ${rule.removedOn}` : ""}); ` +
        `o tema ${rule.theme} passou de ${rule.before.share} (${rule.before.themeThreads} de ${rule.before.threads} threads) ` +
        `para ${rule.after.share} (${rule.after.themeThreads} de ${rule.after.threads}), em ${rule.windowDays} dias antes e depois.`,
      more: (count) => `e mais ${count} (veja \`--json\`).`,
      leftOut: (rules) =>
        `${rules} ${rules === 1 ? "regra ligada a tema ficou" : "regras ligadas a temas ficaram"} de fora por falta de threads nas janelas (lista completa em \`--json\`).`,
    },
    preflight: {
      noRuns:
        "Preflight: nenhuma execução do `apontiq preflight` registrada para este repositório; rode-o antes de abrir os PRs para medir aqui se os temas previstos ainda caem no review.",
      noMatch: (runs) =>
        `${runs} execuções registradas, mas nenhum PR mergeado da janela passou por preflight (o casamento é pela branch de origem ou por um commit do PR, com a execução antes do merge).`,
      matched: (matched, merged, links) => `${matched} de ${plural(merged, "PR mergeado", "PRs mergeados")} passaram por preflight: ${links}.`,
      noClassification: "Sem classificação: rode sem `--no-classify` para comparar os temas previstos com os recebidos.",
      hits: (hits, predicted, share) => `**Previstos que caíram:** ${hits} de ${predicted} temas previstos (${share}) apareceram no review mesmo assim.`,
      perTheme: "Por tema previsto: em quantos PRs ele ainda apareceu nos caminhos previstos, com preflight e sem.",
      withPreflight: "Com preflight",
      baseline: "Sem preflight (linha de base)",
      sample: (appeared, prs, share) => `${appeared} de ${plural(prs, "PR", "PRs")} (${share})`,
      notEnoughData: "poucos dados",
      baselineNote: (minSample) =>
        "Linha de base: PRs sem preflight com threads classificadas nos mesmos caminhos. O scan não lê os arquivos dos PRs, então quem tocou o caminho sem receber thread fica de fora. " +
        `Com menos de ${minSample} PRs de algum lado, a diferença ainda não diz nada.`,
      fewMatched: (matched) => `Ainda são poucos PRs com preflight (${matched}) para concluir algo.`,
    },
  },
};
