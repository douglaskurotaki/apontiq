// Invented data for the README demo (.github/assets/demo.tape): the acme/api
// repository, its review history and the open PR #42. No real people,
// companies or code. The theme slugs are the taxonomy's (src/domain/taxonomy.ts).
// The comments come in the language of the recording, the APONTIQ_LANG that demo.tape sets.
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PullRequest } from "../../../src/domain/types.ts";
import type { PullRequestNode } from "../../../src/github/pull-requests.ts";
import { resolveLanguage } from "../../../src/i18n/language.ts";

const LANGUAGE = resolveLanguage(process.env);

function text(en: string, ptBR: string): string {
  return LANGUAGE === "pt-BR" ? ptBR : en;
}

/** Throwaway directory the setup rebuilds: the git repo, the seeded cache and the classifier stubs. */
export const DEMO_DIR = join(tmpdir(), "apontiq-demo");
export const REPO_DIR = join(DEMO_DIR, "api");
export const CACHE_DIR = join(DEMO_DIR, "cache");
export const STUB_BIN = join(DEMO_DIR, "bin");

/** Fixed clock: the preflight window (90 days back) and its run log do not drift with the recording date. */
export const NOW = new Date("2026-12-08T12:00:00Z");

export const BRANCH = "feat/export-invoices";
export const PR_NUMBER = 42;
/** Classifier recorded in the seeded cache (the default `claude -p` model). */
export const CLASSIFIER = "claude-code:sonnet";

const URL = "https://github.com/acme/api";
const EXPORT = "app/graphql/mutations/export_invoices.rb";
const MIGRATION = "db/migrate/20261207000000_add_status_to_invoices.rb";

interface DemoComment {
  author: string;
  bot?: boolean;
  body: string;
  at: string;
}

/** A review thread with the theme and verdict the seeded cache gives it. */
export interface DemoThread {
  id: string;
  path: string;
  line: number;
  theme: string;
  verdict: "aceite" | "recusa" | "ambigua" | "sem_resposta";
  comments: DemoComment[];
}

const CODERABBIT_MAJOR = `<!-- coderabbit-ai-generated:v1 -->

**<picture><img src="https://example.test/major-16.svg" width="16" height="16" alt=""></picture> Major** · **Performance**

${text("**`invoice.customer` runs one query per invoice (N+1).**", "**`invoice.customer` dispara uma query por fatura (N+1).**")}

${text("Use `invoices.includes(:customer)` before the `map`.", "Use `invoices.includes(:customer)` antes do `map`.")}`;

const CODERABBIT_MINOR = `<!-- coderabbit-ai-generated:v1 -->

**<picture><img src="https://example.test/minor-16.svg" width="16" height="16" alt=""></picture> Minor** · **Maintainability**

${text("**Prefer `CsvExport.new(rows).call` to a class method.**", "**Prefira `CsvExport.new(rows).call` a um método de classe.**")}`;

/** Threads of PR #42. `commits` are the PR's commits, oldest first: replies cite them by SHA. */
export function pullRequestThreads(commits: readonly string[]): DemoThread[] {
  const migrationFix = commits[1]!.slice(0, 7);
  return [
    {
      id: "PRRT_kwDOAcmeApi42_tenant",
      path: EXPORT,
      line: 9,
      theme: "autorizacao-tenant",
      verdict: "sem_resposta",
      comments: [{ author: "bruno", at: "2026-12-07T14:05:00Z", body: text("`Company.find(company_id)` accepts any user's company.\n\nUse `current_user.companies.find(company_id)`: today anyone can export another company's invoices.", "`Company.find(company_id)` aceita a empresa de qualquer usuário.\n\nUse `current_user.companies.find(company_id)`: hoje dá para exportar as faturas de outra empresa.") }],
    },
    {
      id: "PRRT_kwDOAcmeApi42_limit",
      path: EXPORT,
      line: 12,
      theme: "sem-teto",
      verdict: "sem_resposta",
      comments: [{ author: "bruno", at: "2026-12-07T14:08:00Z", body: text("The export has no cap: a large company brings 50,000 invoices in one request.\n\nLimit the period or paginate.", "A exportação não tem teto: uma empresa grande traz 50 mil faturas numa requisição.\n\nLimite o período ou pagine.") }],
    },
    {
      id: "PRRT_kwDOAcmeApi42_nplus1",
      path: EXPORT,
      line: 13,
      theme: "n-mais-1",
      verdict: "sem_resposta",
      comments: [{ author: "coderabbitai", bot: true, at: "2026-12-07T13:20:00Z", body: CODERABBIT_MAJOR }],
    },
    {
      id: "PRRT_kwDOAcmeApi42_index",
      path: MIGRATION,
      line: 4,
      theme: "migration-schema",
      verdict: "aceite",
      comments: [
        { author: "bruno", at: "2026-12-07T14:12:00Z", body: text("`add_index` on `invoices` without `algorithm: :concurrently` blocks writes during the deploy.", "`add_index` em `invoices` sem `algorithm: :concurrently` trava as escritas durante o deploy.") },
        { author: "ana", at: "2026-12-07T16:40:00Z", body: text(`Fixed in ${migrationFix}.`, `Corrigido em ${migrationFix}.`) },
      ],
    },
    {
      id: "PRRT_kwDOAcmeApi42_naming",
      path: EXPORT,
      line: 16,
      theme: "nomeacao-estilo",
      verdict: "recusa",
      comments: [
        { author: "coderabbitai", bot: true, at: "2026-12-07T13:21:00Z", body: CODERABBIT_MINOR },
        { author: "ana", at: "2026-12-07T16:45:00Z", body: text("Won't apply: `CsvExport.call` is the pattern of the other exports.", "Não vou aplicar: `CsvExport.call` é o padrão dos outros exports.") },
      ],
    },
  ];
}

/** PR #42 as GitHub's GraphQL returns it (the shape `fetchPullRequest` reads). */
export function pullRequestNode(commits: readonly string[]): PullRequestNode {
  const threads = pullRequestThreads(commits);
  return {
    number: PR_NUMBER,
    title: "Add invoice export",
    url: `${URL}/pull/${PR_NUMBER}`,
    state: "OPEN",
    createdAt: "2026-12-07T13:00:00Z",
    updatedAt: "2026-12-07T17:10:00Z",
    mergedAt: null,
    headRefName: BRANCH,
    headRefOid: commits.at(-1)!,
    baseRefName: "main",
    author: { login: "ana", __typename: "User" },
    commits: {
      pageInfo: { hasPreviousPage: false, startCursor: null },
      nodes: commits.map((oid) => ({ commit: { oid, message: "Demo commit", author: { user: { login: "ana" } } } })),
    },
    reviewThreads: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: threads.map((thread, index) => ({
        id: thread.id,
        isResolved: false,
        resolvedBy: null,
        isOutdated: false,
        path: thread.path,
        line: thread.line,
        originalLine: thread.line,
        comments: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: thread.comments.map((comment, reply) => ({
            url: `${URL}/pull/${PR_NUMBER}#discussion_r${101 + index * 10 + reply}`,
            body: comment.body,
            createdAt: comment.at,
            author: { login: comment.author, __typename: comment.bot ? "Bot" : "User" },
          })),
        },
      })),
    },
  };
}

/**
 * Opening comments of the merged PRs the scan would have cached: [path, theme, English body, pt-BR body].
 * The two themes the preflight predicts stand out on their paths (5 of 10
 * threads each); the other paths spread the rest of the taxonomy.
 */
const HISTORY: ReadonlyArray<[string, string, string, string]> = [
  ["app/graphql/mutations/cancel_report.rb", "autorizacao-tenant", "Missing `authorize!` before `Report.find`: any logged-in user can cancel another account's report.", "Falta `authorize!` antes de `Report.find`: qualquer usuário logado cancela o relatório de outra conta."],
  ["app/graphql/mutations/update_customer.rb", "autorizacao-tenant", "`Customer.find(customer_id)` has no company scope.", "`Customer.find(customer_id)` sem escopo de empresa."],
  ["app/graphql/mutations/update_customer.rb", "validacao-entrada", "An empty `email` passes and breaks in `deliver_later`.", "`email` vazio passa e quebra no `deliver_later`."],
  ["app/graphql/mutations/archive_invoice.rb", "autorizacao-tenant", "The response changes with whether the id exists: it becomes an existence oracle across companies.", "A resposta muda conforme o id existe ou não: vira oráculo de existência entre empresas."],
  ["app/graphql/mutations/archive_invoice.rb", "nomeacao-estilo", "`archive!` already says what it does; the comment above repeats the code.", "`archive!` já diz o que faz; o comentário em cima repete o código."],
  ["app/graphql/mutations/create_payment.rb", "n-mais-1", "`payment.invoice.company` inside the loop: one query per payment.", "`payment.invoice.company` dentro do loop: uma query por pagamento."],
  ["app/graphql/mutations/create_payment.rb", "validacao-entrada", "A negative `amount` becomes a silent refund.", "`amount` negativo vira estorno silencioso."],
  ["app/graphql/mutations/send_invoice.rb", "autorizacao-tenant", "`Invoice.find(id)` looks outside the user's company. Scope it through `current_user.companies`.", "`Invoice.find(id)` busca fora da empresa do usuário. Escope por `current_user.companies`."],
  ["app/graphql/mutations/send_invoice.rb", "spec-caso-faltando", "The spec for an invoice that was already sent is missing.", "Falta o spec do caso em que a fatura já foi enviada."],
  ["app/graphql/mutations/import_customers.rb", "autorizacao-tenant", "The mutation does not check that the user belongs to the given `company_id`: it can read another company's data.", "A mutation não confere se o usuário pertence à `company_id` recebida: dá para ler dados de outra empresa."],
  ["db/migrate/20260920100000_add_due_date_to_invoices.rb", "migration-schema", "A `NOT NULL` column with no default on `invoices` fails with existing rows; backfill first.", "Coluna `NOT NULL` sem default em `invoices` falha com linhas existentes; faça o backfill antes."],
  ["db/migrate/20260920100000_add_due_date_to_invoices.rb", "nomeacao-estilo", "The migration's name does not say what it does.", "O nome da migration não diz o que ela faz."],
  ["db/migrate/20261001090000_add_index_to_payments.rb", "migration-schema", "Index on `payments` without `algorithm: :concurrently`.", "Índice em `payments` sem `algorithm: :concurrently`."],
  ["db/migrate/20261001090000_add_index_to_payments.rb", "rollout-flag-deploy", "This index has to ship before the code that queries by it.", "Esse índice precisa subir antes do código que consulta por ele."],
  ["db/migrate/20261008150000_change_status_type.rb", "migration-schema", "Changing the column type rewrites the whole table under a lock.", "Trocar o tipo da coluna reescreve a tabela inteira com lock."],
  ["db/migrate/20261008150000_change_status_type.rb", "rollout-flag-deploy", "The previous version of the app still reads the old column during the deploy.", "A versão anterior do app ainda lê a coluna antiga durante o deploy."],
  ["db/migrate/20261014110000_add_company_to_reports.rb", "migration-schema", "`references` without an index on `reports.company_id`.", "`references` sem índice em `reports.company_id`."],
  ["db/migrate/20261014110000_add_company_to_reports.rb", "nomeacao-estilo", "Use `change` instead of `up`/`down` here.", "Use `change` em vez de `up`/`down` aqui."],
  ["db/migrate/20261015100000_add_index_to_customers.rb", "migration-schema", "`add_index` on `customers` without `algorithm: :concurrently` locks the table during the deploy.", "`add_index` em `customers` sem `algorithm: :concurrently` trava a tabela durante o deploy."],
  ["db/migrate/20261015100000_add_index_to_customers.rb", "spec-caso-faltando", "The rollback is not tested.", "Falta testar o rollback."],
  ["app/models/invoice.rb", "logica-incorreta", "`overdue?` ignores the company's time zone.", "`overdue?` ignora o fuso da empresa."],
  ["app/models/invoice.rb", "nomeacao-estilo", "`calc` does not say what it calculates.", "`calc` não diz o que calcula."],
  ["app/models/invoice.rb", "n-mais-1", "`total` adds `items` one by one; use `sum(:amount)`.", "`total` soma `items` um a um; use `sum(:amount)`."],
  ["app/models/payment.rb", "logica-incorreta", "A partial payment marks the invoice as paid.", "Pagamento parcial marca a fatura como paga."],
  ["app/models/payment.rb", "spec-caso-faltando", "The partial payment case is missing.", "Falta o caso de pagamento parcial."],
  ["app/models/customer.rb", "nomeacao-estilo", "Dead method: nobody calls `legacy_code`.", "Método morto: ninguém chama `legacy_code`."],
  ["app/models/customer.rb", "logica-incorreta", "`active?` treats a blocked customer as active.", "`active?` considera cliente bloqueado como ativo."],
  ["app/models/company.rb", "n-mais-1", "`invoices.map(&:customer)` loads one customer per invoice.", "`invoices.map(&:customer)` carrega um cliente por fatura."],
  ["app/models/company.rb", "spec-caso-faltando", "No spec for a company without invoices.", "Sem spec para empresa sem faturas."],
  ["app/models/company.rb", "nomeacao-estilo", "Prefer a `scope` to a class method here.", "Prefira `scope` a método de classe aqui."],
  ["spec/requests/invoices_spec.rb", "spec-nao-trava", "The test only checks the 200 status; it would pass with an empty CSV.", "O teste só confere o status 200; passaria com o CSV vazio."],
  ["spec/requests/invoices_spec.rb", "spec-setup-errado", "The factory creates the invoice in another company; the test passes for the wrong reason.", "A factory cria a fatura em outra empresa; o teste passa pelo motivo errado."],
  ["spec/requests/payments_spec.rb", "spec-caso-faltando", "The case of an invalid `amount` is missing.", "Falta o caso de `amount` inválido."],
  ["spec/requests/payments_spec.rb", "spec-nao-trava", "`expect(response).not_to be_nil` does not pin anything.", "`expect(response).not_to be_nil` não trava nada."],
  ["spec/requests/customers_spec.rb", "spec-setup-errado", "`travel_to` without `travel_back` leaks into the other tests.", "`travel_to` sem `travel_back` vaza para os outros testes."],
  ["spec/requests/customers_spec.rb", "spec-nao-trava", "Only a negative assertion: check the response body.", "Asserção só negativa: confira o corpo da resposta."],
  ["app/services/billing_notifier.rb", "timeout-retry-externo", "A gateway call without a timeout holds the worker.", "Chamada ao gateway sem timeout prende o worker."],
  ["app/services/billing_notifier.rb", "erro-engolido", "`rescue => e` without a log swallows the delivery failure.", "`rescue => e` sem log engole a falha do envio."],
  ["app/services/csv_export.rb", "sem-teto", "`find_each` without a row limit in the export.", "`find_each` sem limite de linhas na exportação."],
  ["app/services/csv_export.rb", "log-metrica", "No metric for the export duration.", "Sem métrica de duração da exportação."],
];

const REVIEWERS = ["bruno", "coderabbitai", "carla"];
const THREADS_PER_PR = 4;

/** The merged PRs, 4 threads each, one every 6 days from late September (inside the 90-day window of NOW). */
export function mergedHistory(): Array<{ pr: PullRequest; themes: Record<string, string> }> {
  const out: Array<{ pr: PullRequest; themes: Record<string, string> }> = [];
  for (let start = 0; start < HISTORY.length; start += THREADS_PER_PR) {
    const index = start / THREADS_PER_PR;
    const number = 18 + index * 2;
    const day = new Date(Date.UTC(2026, 8, 22 + index * 6, 15));
    const themes: Record<string, string> = {};
    const threads = HISTORY.slice(start, start + THREADS_PER_PR).map(([path, theme, en, ptBR], offset) => {
      const id = `PRRT_kwDOAcmeApi${number}_${offset + 1}`;
      themes[id] = theme;
      const author = REVIEWERS[(index + offset) % REVIEWERS.length]!;
      return {
        id,
        path,
        line: 5 + offset * 4,
        originalLine: 5 + offset * 4,
        isResolved: false,
        isOutdated: false,
        comments: [{ author, authorIsBot: author === "coderabbitai", body: text(en, ptBR), createdAt: new Date(day.getTime() + offset * 60_000).toISOString(), url: `${URL}/pull/${number}#discussion_r${number * 100 + offset}` }],
      };
    });
    const mergedAt = new Date(day.getTime() + 86_400_000).toISOString();
    out.push({
      pr: {
        number,
        title: `PR ${number}`,
        url: `${URL}/pull/${number}`,
        author: "ana",
        state: "MERGED",
        createdAt: day.toISOString(),
        mergedAt,
        headRefName: `feature-${number}`,
        headSha: "0".repeat(40),
        baseRefName: "main",
        commitShas: [],
        threads,
      },
      themes,
    });
  }
  return out;
}
