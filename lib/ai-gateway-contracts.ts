export const AI_GATEWAY_ROUTES = {
  project_intake: 'ai-gateway/project-intake',
  roadmap_proposal: 'ai-gateway/roadmap-proposal',
  next_action: 'ai-gateway/next-action',
  replace_action: 'ai-gateway/replace-action',
  decompose_action: 'ai-gateway/decompose-action',
  review_idea: 'ai-gateway/review-idea',
  reexamine_idea: 'ai-gateway/reexamine-idea',
  timer_review: 'ai-gateway/timer-review',
  session_unblock: 'ai-gateway/session-unblock',
  project_recommendation: 'ai-gateway/project-recommendation',
  energy_adaptation: 'ai-gateway/energy-adaptation',
  deadline_proposal: 'ai-gateway/deadline-proposal',
  rest_reschedule: 'ai-gateway/rest-reschedule',
  roadmap_revision: 'ai-gateway/roadmap-revision',
  project_reprise: 'ai-gateway/project-reprise',
  project_closure_review: 'ai-gateway/project-closure-review',
  periodic_insights: 'ai-gateway/periodic-insights',
} as const;

export type AiGatewayOperationName = keyof typeof AI_GATEWAY_ROUTES;
export type AiGatewayRouteSlug = (typeof AI_GATEWAY_ROUTES)[AiGatewayOperationName];
