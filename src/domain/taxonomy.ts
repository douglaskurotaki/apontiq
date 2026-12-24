export interface Theme {
  slug: string;
  group: string;
  description: string;
  /** Severe themes drive the closure check: one left without a decision is worth a warning. */
  severe: boolean;
}

/** Bump when a slug or a description changes meaning: cached classifications are redone. */
export const TAXONOMY_VERSION = 2;

export const OTHER_THEME = "other";

export const THEMES: readonly Theme[] = [
  { group: "Testes", slug: "weak-test", severe: false, description: "nenhum teste falha se o comportamento mudar: asserção fraca ou só negativa, teste passaria com o código errado" },
  { group: "Testes", slug: "missing-test-case", severe: false, description: "falta teste para um ramo, caso de borda ou caminho de erro" },
  { group: "Testes", slug: "missing-test-file", severe: false, description: "classe ou módulo novo sem o arquivo de teste correspondente" },
  { group: "Testes", slug: "wrong-test-setup", severe: false, description: "fixture, factory ou stub errado; teste frágil ou flaky; dado real de cliente no teste" },
  { group: "Comentários e documentação", slug: "unverified-comment-claim", severe: false, description: "comentário de código afirma um fato sobre outro arquivo ou comportamento sem teste que o garanta" },
  { group: "Comentários e documentação", slug: "outdated-comment", severe: false, description: "comentário ou doc contradiz o código, repete o código ou cita PR, ticket ou medição que envelhece" },
  { group: "Comentários e documentação", slug: "incorrect-pr-description", severe: false, description: "a descrição do PR afirma algo falso ou incompleto" },
  { group: "Banco e performance", slug: "n-plus-1", severe: false, description: "N+1, uma query por item, consulta dentro de loop ou resolver" },
  { group: "Banco e performance", slug: "missing-limit", severe: false, description: "entrada, lote, loop ou paginação sem limite" },
  { group: "Banco e performance", slug: "schema-migration", severe: false, description: "migration perigosa (lock em tabela grande, alteração não instantânea), schema editado à mão, índice faltando" },
  { group: "Banco e performance", slug: "incorrect-query", severe: false, description: "query com resultado errado: join, filtro, ordenação ou coluna faltando" },
  { group: "Concorrência e consistência", slug: "race-or-lock", severe: true, description: "condição de corrida, lock faltando ou errado, deadlock, dependência da ordem de chegada" },
  { group: "Concorrência e consistência", slug: "transaction-side-effect", severe: true, description: "efeito colateral antes do commit, falha parcial, callbacks pulados, falta de idempotência" },
  { group: "Segurança", slug: "tenant-authorization", severe: true, description: "autorização faltando, vazamento entre contas ou tenants, escopo de acesso errado, oráculo de existência" },
  { group: "Segurança", slug: "secret-or-sensitive-data", severe: true, description: "segredo ou dado pessoal em código, log, resposta ou teste" },
  { group: "API e entrada", slug: "breaking-contract", severe: true, description: "mudança que quebra API, schema ou payload para clientes existentes" },
  { group: "API e entrada", slug: "input-validation", severe: true, description: "entrada inválida, nula ou invertida vira erro 500 ou falha silenciosa" },
  { group: "API e entrada", slug: "nil-or-edge-case", severe: true, description: "erro em nil/null, coleção vazia ou valor inesperado em runtime" },
  { group: "Erros e integrações", slug: "swallowed-error", severe: false, description: "erro engolido, tipo de erro errado, mistura de padrão de retorno e exceção" },
  { group: "Erros e integrações", slug: "external-timeout-retry", severe: false, description: "chamada externa sem timeout, retry que prende worker ou processo" },
  { group: "Deploy e operação", slug: "rollout-flag-deploy", severe: false, description: "feature flag (default, leitura), ordem de deploy, compatibilidade entre versões, backfill" },
  { group: "Deploy e operação", slug: "logging-metrics", severe: false, description: "log, métrica ou observabilidade faltando ou errada" },
  { group: "Arquitetura e código", slug: "architecture-convention", severe: false, description: "camada ou pasta errada, padrão do time não seguido" },
  { group: "Arquitetura e código", slug: "duplication-reuse", severe: false, description: "duplica algo que já existe; deveria reusar classe, enum ou helper existente" },
  { group: "Arquitetura e código", slug: "naming-style", severe: false, description: "nome, estilo, legibilidade, código morto" },
  { group: "Arquitetura e código", slug: "incorrect-logic", severe: false, description: "regra de negócio implementada errada (cálculo, condição, estado) que não cabe nos temas acima" },
];

export const THEME_SLUGS: readonly string[] = THEMES.map((theme) => theme.slug);

const SEVERE = new Set(THEMES.filter((theme) => theme.severe).map((theme) => theme.slug));

export function isSevere(slug: string): boolean {
  return SEVERE.has(slug);
}
