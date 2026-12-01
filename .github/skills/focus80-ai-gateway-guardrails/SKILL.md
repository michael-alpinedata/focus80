---
name: focus80-ai-gateway-guardrails
description: Protège le contrat, les budgets tokens, la sécurité et les limites de supabase/functions/ai-gateway avec Groq.
---

# Garde-fous AI Gateway (Focus80)

- `supabase/functions/ai-gateway/` est l'unique frontière vers le fournisseur IA (Groq, modèle `openai/gpt-oss-20b`, plan Free, ZDR actif, sans passage payant ni fallback multi-fournisseur).
- Respecte la liste blanche d'opérations V1 (`project_intake` uniquement, sauf si une issue dédiée ajoute explicitement une nouvelle opération avec son contrat).
- Respecte les limites d'entrée (`message` max 4 000 caractères, `history` max 8 messages / 1 200 par message / 5 000 au total) et rejette les champs superflus.
- Garde les prompts ciblés (environ 1 000 à 2 500 tokens d'entrée) et les plafonds de complétion explicites par opération (`650` pour `project_intake`).
- Ne mets jamais `GROQ_API_KEY` côté client (`EXPO_PUBLIC_*`), n'envoie pas d'ID utilisateur ou de lignes DB inutiles au fournisseur, et ne logue jamais de secrets ni payloads sensibles.