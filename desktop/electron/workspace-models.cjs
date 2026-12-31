const { buildCustomModelOptions, makeCatalogKey } = require("./provider-service.cjs");

// Keep the active ACP catalog and its credential boundary intact. Search only
// needs display labels and catalog IDs, never provider records or endpoints.
function otherModels(store) {
  return buildCustomModelOptions(store).filter(m => m.providerId !== store.activeProviderId)
    .map(({ providerId, providerName, modelId, name }) => ({ providerId, providerName, modelId, name }));
}

function ownerOf(store, modelId) {
  if (!modelId) return null;
  const candidates = store.providers.filter(p =>
    p.models?.some(id => makeCatalogKey(p.id, id) === modelId));
  return candidates.length === 1 ? candidates[0].id : null;
}

function switcher({ read, busy, apply, restart }) {
  let switching = false;
  const select = async ({ providerId, modelId } = {}) => {
    if (switching || busy()) throw Error("WORKSPACE_BUSY");
    const old = read();
    const provider = old.providers.find(p => p.id === providerId);
    const raw = provider?.models?.find(m => makeCatalogKey(providerId, m) === modelId);
    if (!raw || providerId === old.activeProviderId || !provider.baseUrl || ownerOf(old, modelId) !== providerId) {
      throw Error("STALE_MODEL");
    }
    // The first configured model is the default when opening a new session.
    // Preserve the rest of the provider, including credentials and per-model limits.
    const selected = { ...provider, useForSessionSummary: true, models: [raw, ...provider.models.filter(m => m !== raw)] };
    const next = { ...old, activeProviderId: providerId,
      providers: old.providers.map(p => p === provider ? selected : p) };
    switching = true;
    try {
      await apply(next);
      await restart();
      return next;
    } catch {
      await apply(old);
      await restart();
      throw Error("PROVIDER_SWITCH_FAILED");
    } finally {
      switching = false;
    }
  };
  select.pending = () => switching;
  return select;
}

module.exports = { otherModels, ownerOf, switcher };
