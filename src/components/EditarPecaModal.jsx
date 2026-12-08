import { Check, ChevronDown, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DatabaseService from "../services/DatabaseService";
import { formatMm } from "../utils/units";

function calcularContrasteTexto(hex) {
  const clean = String(hex || "").replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 145 ? "#050505" : "#ffffff";
}

function escurecerHex(hex, fator = 0.78) {
  const clean = String(hex || "").replace("#", "");
  if (clean.length !== 6) return "#555555";
  const conv = (start) =>
    Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(start, start + 2), 16) * fator)))
      .toString(16)
      .padStart(2, "0");
  return `#${conv(0)}${conv(2)}${conv(4)}`;
}

function formatarErroSupabase(err, fallback) {
  const msg = String(err?.message || "");
  if (err?.code === "23505" || msg.includes("duplicate key")) {
    return "Já existe um registro com essa combinação ou nome.";
  }
  if (
    err?.code === "42501" ||
    msg.toLowerCase().includes("row-level security") ||
    msg.toLowerCase().includes("permission")
  ) {
    return "Permissão negada no Supabase. Verifique se a migration 004 foi aplicada.";
  }
  return msg || fallback;
}

function normalizarBusca(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const DESENHOS_DISPONIVEIS = [
  "Gaxeta",
  "Raspador",
  "Raspador metálico",
  "Retentor",
  "Conjunto",
  "Buffer seal",
  "Anel",
  "Arruela",
  "V-Ring",
];

const CORES_PRESET = [
  "#e4c7aa",
  "#64748b",
  "#a1a1aa",
  "#f472b6",
  "#a3e635",
  "#fb923c",
  "#fbbf24",
  "#2dd4bf",
  "#22d3ee",
  "#3b82f6",
];

/**
 * Seletor com busca inline para listas grandes (perfis, materiais, categorias).
 * Renderiza o dropdown em portal fixo para flutuar sobre o modal sem expandir o card.
 */
function SeletorPesquisavel({
  id,
  value,
  options,
  placeholder = "Selecionar...",
  searchPlaceholder = "Filtrar opções...",
  emptyOptionLabel = null,
  disabled = false,
  onChange,
  onCreateFromSearch = null,
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [coords, setCoords] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const inputRef = useRef(null);

  const calcularCoords = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const espacoAbaixo = window.innerHeight - rect.bottom;
    const abrirAcima = espacoAbaixo < 290 && rect.top > espacoAbaixo;
    return {
      left: rect.left,
      width: rect.width,
      top: abrirAcima ? undefined : rect.bottom + 6,
      bottom: abrirAcima ? window.innerHeight - rect.top + 6 : undefined,
    };
  }, []);

  const opcaoAtual = useMemo(
    () => options.find((o) => String(o.value) === String(value)) || null,
    [options, value]
  );

  const termoNorm = normalizarBusca(busca);

  const opcoesFiltradas = useMemo(() => {
    if (!termoNorm) return options;
    return options.filter((o) => normalizarBusca(o.label).includes(termoNorm));
  }, [options, termoNorm]);

  const correspondenciaExata = useMemo(
    () => Boolean(termoNorm) && options.some((o) => normalizarBusca(o.label) === termoNorm),
    [options, termoNorm]
  );

  useEffect(() => {
    if (!aberto) return;
    inputRef.current?.focus();

    const onMouseDown = (e) => {
      const clicouTrigger = triggerRef.current?.contains(e.target);
      const clicouPopover = popoverRef.current?.contains(e.target);
      if (!clicouTrigger && !clicouPopover) {
        setAberto(false);
        setBusca("");
      }
    };

    const onKeyDownCapture = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setAberto(false);
        setBusca("");
      }
    };

    const onReposicionar = (e) => {
      if (e.type === "scroll" && popoverRef.current?.contains(e.target)) return;
      setCoords(calcularCoords());
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDownCapture, true);
    window.addEventListener("resize", onReposicionar);
    document.addEventListener("scroll", onReposicionar, true);

    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDownCapture, true);
      window.removeEventListener("resize", onReposicionar);
      document.removeEventListener("scroll", onReposicionar, true);
    };
  }, [aberto, calcularCoords]);

  const abrirOuFechar = () => {
    if (disabled) return;
    if (aberto) {
      setAberto(false);
      setBusca("");
    } else {
      setCoords(calcularCoords());
      setBusca("");
      setAberto(true);
    }
  };

  const selecionar = (val) => {
    onChange(val);
    setAberto(false);
    setBusca("");
  };

  const handleKeyDownInput = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (opcoesFiltradas.length > 0) {
        selecionar(opcoesFiltradas[0].value);
      } else if (busca.trim() && onCreateFromSearch) {
        const termo = busca.trim();
        setAberto(false);
        setBusca("");
        onCreateFromSearch(termo);
      }
    }
  };

  const temValor = value !== "" && value !== null && value !== undefined;

  return (
    <div ref={triggerRef} className="relative flex-1 min-w-0">
      <div className="flex items-center gap-1.5">
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-expanded={aberto}
          aria-haspopup="listbox"
          onClick={abrirOuFechar}
          className={`w-full h-11 px-3.5 rounded-xl border text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            aberto
              ? "border-accent-gold/70 bg-black/60 text-white"
              : "border-white/15 bg-black/40 hover:border-white/30 text-white"
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0 truncate">
            {opcaoAtual?.badge && (
              <span
                className="w-2.5 h-2.5 rounded-full border shrink-0"
                style={{
                  backgroundColor: opcaoAtual.badge.bg,
                  borderColor: opcaoAtual.badge.border,
                }}
              />
            )}
            <span className={`truncate ${opcaoAtual ? "text-white font-medium" : "text-white/50"}`}>
              {opcaoAtual ? opcaoAtual.label : emptyOptionLabel || placeholder}
            </span>
          </span>

          <span className="flex items-center gap-1 shrink-0">
            {emptyOptionLabel && temValor && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Limpar seleção"
                title="Limpar seleção"
                onClick={(e) => {
                  e.stopPropagation();
                  selecionar("");
                }}
                className="p-1 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X size={14} />
              </span>
            )}
            <ChevronDown
              size={16}
              className={`text-white/50 transition-transform duration-150 ${aberto ? "rotate-180 text-accent-gold" : ""}`}
            />
          </span>
        </button>
      </div>

      {aberto &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              left: coords.left,
              width: coords.width,
              top: coords.top,
              bottom: coords.bottom,
            }}
            className="fixed z-[60] rounded-xl border border-white/15 bg-[#1e1e1e] shadow-2xl shadow-black/80 overflow-hidden"
          >
            <div className="p-2.5 border-b border-white/10 bg-black/30 flex items-center gap-2">
              <Search size={14} className="text-white/40 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={handleKeyDownInput}
                placeholder={searchPlaceholder}
                className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
              />
              {busca && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setBusca("");
                    inputRef.current?.focus();
                  }}
                  className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
              <span className="text-[11px] font-mono text-white/40 tabular-nums shrink-0">
                {opcoesFiltradas.length} de {options.length}
              </span>
            </div>

            <div role="listbox" className="max-h-56 overflow-y-auto p-1.5 flex flex-col gap-0.5">
              {emptyOptionLabel && !termoNorm && (
                <button
                  type="button"
                  role="option"
                  aria-selected={!temValor}
                  onClick={() => selecionar("")}
                  className={`w-full px-3 py-2 rounded-lg text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    !temValor
                      ? "bg-accent-gold/15 text-accent-gold font-medium"
                      : "text-white/60 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="truncate">{emptyOptionLabel}</span>
                  {!temValor && <Check size={14} className="shrink-0" />}
                </button>
              )}

              {opcoesFiltradas.length === 0 ? (
                <p className="px-3 py-4 text-xs text-center text-white/45">
                  Nenhuma opção encontrada para &ldquo;{busca.trim()}&rdquo;.
                </p>
              ) : (
                opcoesFiltradas.map((op) => {
                  const ativo = String(op.value) === String(value);
                  return (
                    <button
                      key={op.value}
                      type="button"
                      role="option"
                      aria-selected={ativo}
                      onClick={() => selecionar(op.value)}
                      className={`w-full px-3 py-2 rounded-lg text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        ativo
                          ? "bg-accent-gold/15 text-accent-gold font-medium"
                          : "text-white/85 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {op.badge && (
                          <span
                            className="w-2.5 h-2.5 rounded-full border shrink-0"
                            style={{
                              backgroundColor: op.badge.bg,
                              borderColor: op.badge.border,
                            }}
                          />
                        )}
                        <span className="truncate">{op.label}</span>
                      </span>
                      {ativo && <Check size={14} className="shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            {onCreateFromSearch && busca.trim() && !correspondenciaExata && (
              <div className="p-1.5 border-t border-white/10 bg-black/25">
                <button
                  type="button"
                  onClick={() => {
                    const termo = busca.trim();
                    setAberto(false);
                    setBusca("");
                    onCreateFromSearch(termo);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-accent-gold hover:bg-accent-gold/10 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus size={14} className="shrink-0" />
                  <span className="truncate">Criar &ldquo;{busca.trim()}&rdquo;</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

function EditarPecaModalInterno({ peca, categorias, perfis, materiais, aplicacoes, onClose, onCatalogoMudou }) {
  const initialCategoriaId =
    peca.categoriaId || categorias.find((c) => c.nome === peca.tipo)?.id || categorias[0]?.id || "";
  const initialPerfil = peca.perfil || "";
  const initialMaterial = peca.material && peca.material !== "—" ? peca.material : "";
  const initialAplicacoes = useMemo(
    () => (Array.isArray(peca.aplicacoes) ? peca.aplicacoes : []),
    [peca.aplicacoes]
  );

  const [categoriaId, setCategoriaId] = useState(() => initialCategoriaId);
  const [perfil, setPerfil] = useState(() => initialPerfil);
  const [material, setMaterial] = useState(() => initialMaterial);
  const [aplicacoesSel, setAplicacoesSel] = useState(() => initialAplicacoes);

  const [filtroApp, setFiltroApp] = useState("");
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState(null);

  // Sub-formulários inline: "categoria" | "perfil" | "material" | "aplicacao"
  const [painelAtivo, setPainelAtivo] = useState(null);
  const [modoPainel, setModoPainel] = useState(null); // "create" | "edit" | "delete"

  // Campos temporários para categoria
  const [catNome, setCatNome] = useState("");
  const [catCor, setCatCor] = useState("#e4c7aa");
  const [catDesenho, setCatDesenho] = useState("Gaxeta");

  // Campo temporário para perfil / material
  const [textoOpcao, setTextoOpcao] = useState("");

  // Campos temporários para aplicação
  const [appEditId, setAppEditId] = useState(null);
  const [appNome, setAppNome] = useState("");
  const [appGenerica, setAppGenerica] = useState(false);

  const categoriaAtual = categorias.find((c) => Number(c.id) === Number(categoriaId)) || null;

  const isDirty = useMemo(() => {
    if (Number(categoriaId) !== Number(initialCategoriaId)) return true;
    if (perfil !== initialPerfil) return true;
    if (material !== initialMaterial) return true;
    const a = [...aplicacoesSel].sort().join(",");
    const b = [...initialAplicacoes].sort().join(",");
    return a !== b;
  }, [categoriaId, initialCategoriaId, perfil, initialPerfil, material, initialMaterial, aplicacoesSel, initialAplicacoes]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || saving) return;
      if (painelAtivo) {
        setPainelAtivo(null);
        setModoPainel(null);
        setErro(null);
      } else {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, painelAtivo, saving]);

  const fecharSubPainel = () => {
    setPainelAtivo(null);
    setModoPainel(null);
    setErro(null);
  };

  const abrirCriarCategoria = () => {
    setErro(null);
    setPainelAtivo("categoria");
    setModoPainel("create");
    setCatNome("");
    setCatCor("#e4c7aa");
    setCatDesenho("Gaxeta");
  };

  const abrirEditarCategoria = () => {
    if (!categoriaAtual) return;
    setErro(null);
    setPainelAtivo("categoria");
    setModoPainel("edit");
    setCatNome(categoriaAtual.nome);
    setCatCor(categoriaAtual.badge?.bg || "#e4c7aa");
    setCatDesenho(categoriaAtual.desenhoChave || "Gaxeta");
  };

  const abrirExcluirCategoria = () => {
    if (!categoriaAtual || categoriaAtual.slug === "outros") return;
    setErro(null);
    setPainelAtivo("categoria");
    setModoPainel("delete");
  };

  const confirmarCategoria = async () => {
    if (modoPainel !== "delete" && !catNome.trim()) return;
    setSaving(true);
    setErro(null);
    try {
      const badgeText = calcularContrasteTexto(catCor);
      const badgeBorder = escurecerHex(catCor);
      if (modoPainel === "create") {
        const criada = await DatabaseService.criarCategoria({
          nome: catNome,
          badgeBg: catCor,
          badgeText,
          badgeBorder,
          desenhoChave: catDesenho,
        });
        setCategoriaId(criada.id);
      } else if (modoPainel === "edit" && categoriaAtual) {
        await DatabaseService.atualizarCategoria(categoriaAtual.id, {
          nome: catNome,
          badgeBg: catCor,
          badgeText,
          badgeBorder,
          desenhoChave: catDesenho,
        });
      } else if (modoPainel === "delete" && categoriaAtual) {
        await DatabaseService.excluirCategoria(categoriaAtual.id);
        const fallbackOutros =
          DatabaseService.getCategorias().find((c) => c.slug === "outros") || DatabaseService.getCategorias()[0];
        if (fallbackOutros) setCategoriaId(fallbackOutros.id);
      }
      await onCatalogoMudou?.();
      fecharSubPainel();
    } catch (err) {
      setErro(formatarErroSupabase(err, "Erro ao atualizar categoria."));
    } finally {
      setSaving(false);
    }
  };

  const abrirPainelTexto = (tipoPainel, modo, valorInicial = "") => {
    setErro(null);
    setPainelAtivo(tipoPainel);
    setModoPainel(modo);
    setTextoOpcao(valorInicial);
  };

  const confirmarPerfil = async () => {
    if (modoPainel !== "delete" && !textoOpcao.trim()) return;
    setSaving(true);
    setErro(null);
    try {
      if (modoPainel === "create") {
        const criado = await DatabaseService.criarPerfil(textoOpcao);
        setPerfil(criado);
      } else if (modoPainel === "edit" && perfil) {
        await DatabaseService.renomearPerfil(perfil, textoOpcao);
        setPerfil(textoOpcao.trim());
      } else if (modoPainel === "delete" && perfil) {
        await DatabaseService.excluirPerfil(perfil);
        setPerfil("");
      }
      await onCatalogoMudou?.();
      fecharSubPainel();
    } catch (err) {
      setErro(formatarErroSupabase(err, "Erro ao atualizar perfil."));
    } finally {
      setSaving(false);
    }
  };

  const confirmarMaterial = async () => {
    if (modoPainel !== "delete" && !textoOpcao.trim()) return;
    setSaving(true);
    setErro(null);
    try {
      if (modoPainel === "create") {
        const criado = await DatabaseService.criarMaterial(textoOpcao);
        setMaterial(criado);
      } else if (modoPainel === "edit" && material) {
        await DatabaseService.renomearMaterial(material, textoOpcao);
        setMaterial(textoOpcao.trim());
      } else if (modoPainel === "delete" && material) {
        await DatabaseService.excluirMaterial(material);
        setMaterial("");
      }
      await onCatalogoMudou?.();
      fecharSubPainel();
    } catch (err) {
      setErro(formatarErroSupabase(err, "Erro ao atualizar material."));
    } finally {
      setSaving(false);
    }
  };

  const toggleAplicacao = (slug) => {
    setAplicacoesSel((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const abrirCriarAplicacao = () => {
    setErro(null);
    setPainelAtivo("aplicacao");
    setModoPainel("create");
    setAppEditId(null);
    setAppNome("");
    setAppGenerica(false);
  };

  const abrirEditarAplicacao = (app) => {
    setErro(null);
    setPainelAtivo("aplicacao");
    setModoPainel("edit");
    setAppEditId(app.id);
    setAppNome(app.nome);
    setAppGenerica(Boolean(app.generica));
  };

  const abrirExcluirAplicacao = (app) => {
    setErro(null);
    setPainelAtivo("aplicacao");
    setModoPainel("delete");
    setAppEditId(app.id);
    setAppNome(app.nome);
  };

  const confirmarAplicacao = async () => {
    if (modoPainel !== "delete" && !appNome.trim()) return;
    setSaving(true);
    setErro(null);
    try {
      if (modoPainel === "create") {
        const criada = await DatabaseService.criarAplicacao({ nome: appNome, generica: appGenerica });
        setAplicacoesSel((prev) => (prev.includes(criada.slug) ? prev : [...prev, criada.slug]));
      } else if (modoPainel === "edit" && appEditId) {
        await DatabaseService.renomearAplicacao(appEditId, { nome: appNome, generica: appGenerica });
      } else if (modoPainel === "delete" && appEditId) {
        const removida = aplicacoes.find((a) => a.id === appEditId);
        await DatabaseService.excluirAplicacao(appEditId);
        if (removida) {
          setAplicacoesSel((prev) => prev.filter((s) => s !== removida.slug));
        }
      }
      await onCatalogoMudou?.();
      fecharSubPainel();
    } catch (err) {
      setErro(formatarErroSupabase(err, "Erro ao atualizar aplicação."));
    } finally {
      setSaving(false);
    }
  };

  const handleSalvarPeca = async (e) => {
    e.preventDefault();
    if (!categoriaId) {
      setErro("Selecione uma categoria.");
      return;
    }
    setSaving(true);
    setErro(null);
    try {
      await DatabaseService.atualizarPeca(peca.id, {
        categoriaId: Number(categoriaId),
        perfil,
        material: material || "—",
        aplicacoes: aplicacoesSel,
      });
      await onCatalogoMudou?.();
      onClose();
    } catch (err) {
      setErro(formatarErroSupabase(err, "Não foi possível salvar as alterações da peça."));
    } finally {
      setSaving(false);
    }
  };

  const categoriaOptions = useMemo(
    () =>
      categorias.map((c) => ({
        value: c.id,
        label: c.nome,
        badge: c.badge,
      })),
    [categorias]
  );

  const perfilOptions = useMemo(
    () => perfis.map((p) => ({ value: p, label: p })),
    [perfis]
  );

  const materialOptions = useMemo(
    () => materiais.map((m) => ({ value: m, label: m })),
    [materiais]
  );

  const aplicacoesFiltradas = useMemo(() => {
    const t = normalizarBusca(filtroApp);
    if (!t) return aplicacoes;
    return aplicacoes.filter((a) => normalizarBusca(a.nome).includes(t));
  }, [aplicacoes, filtroApp]);

  const resumoMedidas = useMemo(() => {
    const partes = [];
    if (Number.isFinite(peca.interno)) partes.push(`ØI ${formatMm(peca.interno)}`);
    if (Number.isFinite(peca.externo)) partes.push(`ØE ${formatMm(peca.externo)}`);
    if (Number.isFinite(peca.altura)) partes.push(`Alt ${formatMm(peca.altura)}`);
    return partes.length > 0 ? `${partes.join(" · ")} mm` : null;
  }, [peca.altura, peca.externo, peca.interno]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="editar-peca-titulo"
    >
      <form
        onSubmit={handleSalvarPeca}
        className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-white/15 bg-[#161616] shadow-2xl shadow-black/80 flex flex-col overflow-hidden animate-fade-in-up"
      >
        {/* Cabeçalho fixo */}
        <div className="shrink-0 bg-[#1a1a1a] border-b border-white/10 px-6 py-4 flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
              <h2 id="editar-peca-titulo" className="font-anton uppercase italic tracking-wide text-xl text-white">
                Editar Peça
              </h2>
              <span className="font-anton text-accent-gold text-xl tracking-wide truncate">{peca.codigo}</span>
              {peca.referencia && peca.referencia !== peca.codigo && (
                <span className="font-mono text-xs text-white/50 truncate">Ref. {peca.referencia}</span>
              )}
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Fechar modal"
              className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
            >
              <X size={20} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {categoriaAtual && (
              <span
                className="px-2.5 py-0.5 rounded-md font-mono border font-bold"
                style={{
                  backgroundColor: categoriaAtual.badge?.bg,
                  color: categoriaAtual.badge?.text,
                  borderColor: categoriaAtual.badge?.border,
                }}
              >
                {categoriaAtual.nome}
              </span>
            )}
            <span className="text-white/80 font-medium">{perfil || "Sem perfil"}</span>
            <span className="text-white/30">·</span>
            <span className="text-white/65">{material || "Sem material"}</span>
            {resumoMedidas && (
              <>
                <span className="text-white/30">·</span>
                <span className="font-mono text-white/55">{resumoMedidas}</span>
              </>
            )}
          </div>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {/* Categoria (Tipo) */}
          <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="edit-categoria" className="text-sm font-bold text-white/90">
                Categoria (Tipo)
              </label>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={saving}
                  onClick={abrirCriarCategoria}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-accent-gold transition-colors cursor-pointer"
                >
                  <Plus size={12} /> Nova
                </button>
                <button
                  type="button"
                  disabled={saving || !categoriaAtual}
                  onClick={abrirEditarCategoria}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white/80 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Pencil size={12} /> Editar
                </button>
                <button
                  type="button"
                  disabled={saving || !categoriaAtual || categoriaAtual.slug === "outros"}
                  onClick={abrirExcluirCategoria}
                  title={
                    categoriaAtual?.slug === "outros"
                      ? "A categoria Outros não pode ser excluída"
                      : "Excluir categoria"
                  }
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:border-accent-red/50 hover:text-accent-red text-white/70 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 size={12} /> Excluir
                </button>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <SeletorPesquisavel
                id="edit-categoria"
                value={categoriaId}
                options={categoriaOptions}
                placeholder="Selecione uma categoria"
                searchPlaceholder="Filtrar categorias..."
                disabled={saving}
                onChange={(val) => setCategoriaId(Number(val))}
              />
              {categoriaAtual && (
                <span
                  className="h-11 px-3 rounded-xl text-xs font-mono border font-bold shrink-0 flex items-center"
                  style={{
                    backgroundColor: categoriaAtual.badge?.bg,
                    color: categoriaAtual.badge?.text,
                    borderColor: categoriaAtual.badge?.border,
                  }}
                >
                  {categoriaAtual.nome}
                </span>
              )}
            </div>

            {painelAtivo === "categoria" && (
              <div className="p-3.5 rounded-xl border border-accent-gold/30 bg-black/30 flex flex-col gap-3">
                {modoPainel === "delete" ? (
                  <>
                    <p className="text-xs text-white/80 leading-relaxed">
                      Excluir a categoria <strong>{categoriaAtual?.nome}</strong>? Todas as peças dessa categoria
                      passarão para <strong>Outros</strong>.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={confirmarCategoria}
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-red-700 text-xs font-bold text-white cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="flex flex-col gap-1 sm:col-span-2">
                        <span className="text-xs text-white/70">Nome da categoria</span>
                        <input
                          type="text"
                          value={catNome}
                          onChange={(e) => setCatNome(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              confirmarCategoria();
                            }
                          }}
                          placeholder="Ex.: Guia Especial"
                          className="bg-black/50 border border-white/20 rounded-lg px-3 h-9 text-sm text-white focus:outline-none focus:border-accent-gold"
                        />
                      </label>
                      <div className="flex flex-col gap-1">
                        <span className="text-xs text-white/70">Cor do badge</span>
                        <div className="flex items-center gap-2 h-9">
                          <input
                            type="color"
                            aria-label="Escolher cor personalizada"
                            value={catCor}
                            onChange={(e) => setCatCor(e.target.value)}
                            className="w-10 h-9 rounded border border-white/20 bg-transparent cursor-pointer shrink-0"
                          />
                          <span
                            className="px-2.5 py-1 rounded text-xs font-mono border font-bold truncate"
                            style={{
                              backgroundColor: catCor,
                              color: calcularContrasteTexto(catCor),
                              borderColor: escurecerHex(catCor),
                            }}
                          >
                            {catNome || "Preview"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-white/50 mr-1">Cores rápidas:</span>
                      {CORES_PRESET.map((hex) => {
                        const selecionada = catCor.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Selecionar cor ${hex}`}
                            onClick={() => setCatCor(hex)}
                            className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                              selecionada ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#161616]" : "hover:scale-105"
                            }`}
                            style={{
                              backgroundColor: hex,
                              borderColor: escurecerHex(hex),
                            }}
                          />
                        );
                      })}
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-white/70">Desenho técnico</span>
                      <select
                        value={catDesenho}
                        onChange={(e) => setCatDesenho(e.target.value)}
                        className="bg-black/50 border border-white/20 rounded-lg px-3 h-9 text-sm text-white focus:outline-none focus:border-accent-gold cursor-pointer"
                      >
                        {DESENHOS_DISPONIVEIS.map((d) => (
                          <option key={d} value={d} className="bg-zinc-900 text-white">
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving || !catNome.trim()}
                        onClick={confirmarCategoria}
                        className="px-3 py-1.5 rounded-lg bg-accent-gold text-black text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-40"
                      >
                        {modoPainel === "create" ? "Criar categoria" : "Salvar categoria"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Perfil */}
          <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="edit-perfil" className="text-sm font-bold text-white/90">
                Perfil{" "}
                <span className="text-xs font-normal text-white/45">({perfis.length})</span>
              </label>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => abrirPainelTexto("perfil", "create", "")}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-accent-gold transition-colors cursor-pointer"
                >
                  <Plus size={12} /> Novo
                </button>
                <button
                  type="button"
                  disabled={saving || !perfil}
                  onClick={() => abrirPainelTexto("perfil", "edit", perfil)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white/80 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Pencil size={12} /> Renomear
                </button>
                <button
                  type="button"
                  disabled={saving || !perfil}
                  onClick={() => abrirPainelTexto("perfil", "delete", perfil)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:border-accent-red/50 hover:text-accent-red text-white/70 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 size={12} /> Excluir
                </button>
              </div>
            </div>

            <SeletorPesquisavel
              id="edit-perfil"
              value={perfil}
              options={perfilOptions}
              emptyOptionLabel="— (Não informado)"
              searchPlaceholder="Buscar perfil (ex.: AG 15, B, O-ring)..."
              disabled={saving}
              onChange={setPerfil}
              onCreateFromSearch={(termo) => abrirPainelTexto("perfil", "create", termo)}
            />

            {painelAtivo === "perfil" && (
              <div className="p-3.5 rounded-xl border border-accent-gold/30 bg-black/30 flex flex-col gap-3">
                {modoPainel === "delete" ? (
                  <>
                    <p className="text-xs text-white/80 leading-relaxed">
                      Excluir o perfil <strong>{perfil}</strong>? As peças que usam esse perfil ficarão sem perfil
                      informado.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={confirmarPerfil}
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-red-700 text-xs font-bold text-white cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-white/70">
                        {modoPainel === "create" ? "Novo perfil" : `Renomear "${perfil}" em todas as peças`}
                      </span>
                      <input
                        type="text"
                        value={textoOpcao}
                        onChange={(e) => setTextoOpcao(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            confirmarPerfil();
                          }
                        }}
                        placeholder="Ex.: AG 15"
                        className="bg-black/50 border border-white/20 rounded-lg px-3 h-9 text-sm text-white focus:outline-none focus:border-accent-gold"
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving || !textoOpcao.trim()}
                        onClick={confirmarPerfil}
                        className="px-3 py-1.5 rounded-lg bg-accent-gold text-black text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-40"
                      >
                        {modoPainel === "create" ? "Criar perfil" : "Renomear perfil"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Material */}
          <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="edit-material" className="text-sm font-bold text-white/90">
                Material{" "}
                <span className="text-xs font-normal text-white/45">({materiais.length})</span>
              </label>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => abrirPainelTexto("material", "create", "")}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-accent-gold transition-colors cursor-pointer"
                >
                  <Plus size={12} /> Novo
                </button>
                <button
                  type="button"
                  disabled={saving || !material}
                  onClick={() => abrirPainelTexto("material", "edit", material)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white/80 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Pencil size={12} /> Renomear
                </button>
                <button
                  type="button"
                  disabled={saving || !material}
                  onClick={() => abrirPainelTexto("material", "delete", material)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:border-accent-red/50 hover:text-accent-red text-white/70 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 size={12} /> Excluir
                </button>
              </div>
            </div>

            <SeletorPesquisavel
              id="edit-material"
              value={material}
              options={materialOptions}
              emptyOptionLabel="— (Não informado)"
              searchPlaceholder="Buscar material (ex.: PU, NBR, Polymax)..."
              disabled={saving}
              onChange={setMaterial}
              onCreateFromSearch={(termo) => abrirPainelTexto("material", "create", termo)}
            />

            {painelAtivo === "material" && (
              <div className="p-3.5 rounded-xl border border-accent-gold/30 bg-black/30 flex flex-col gap-3">
                {modoPainel === "delete" ? (
                  <>
                    <p className="text-xs text-white/80 leading-relaxed">
                      Excluir o material <strong>{material}</strong>? As peças que usam esse material ficarão sem
                      material informado.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={confirmarMaterial}
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-red-700 text-xs font-bold text-white cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-white/70">
                        {modoPainel === "create" ? "Novo material" : `Renomear "${material}" em todas as peças`}
                      </span>
                      <input
                        type="text"
                        value={textoOpcao}
                        onChange={(e) => setTextoOpcao(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            confirmarMaterial();
                          }
                        }}
                        placeholder="Ex.: Poliuretano 95 Shore"
                        className="bg-black/50 border border-white/20 rounded-lg px-3 h-9 text-sm text-white focus:outline-none focus:border-accent-gold"
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving || !textoOpcao.trim()}
                        onClick={confirmarMaterial}
                        className="px-3 py-1.5 rounded-lg bg-accent-gold text-black text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-40"
                      >
                        {modoPainel === "create" ? "Criar material" : "Renomear material"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Aplicações */}
          <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-white/90">
                Aplicações{" "}
                <span className="text-xs font-normal text-white/50">(nenhuma marcada = peça genérica)</span>
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={abrirCriarAplicacao}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-accent-gold transition-colors cursor-pointer"
              >
                <Plus size={12} /> Nova
              </button>
            </div>

            {aplicacoes.length > 6 && (
              <div className="flex items-center gap-2 px-3 h-9 rounded-lg border border-white/15 bg-black/40">
                <Search size={14} className="text-white/40 shrink-0" />
                <input
                  type="text"
                  value={filtroApp}
                  onChange={(e) => setFiltroApp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder="Filtrar aplicações..."
                  className="flex-1 bg-transparent text-xs text-white placeholder:text-white/40 focus:outline-none"
                />
                {filtroApp && (
                  <button
                    type="button"
                    aria-label="Limpar filtro de aplicações"
                    onClick={() => setFiltroApp("")}
                    className="text-white/40 hover:text-white cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {aplicacoesFiltradas.map((app) => {
                const ativo = aplicacoesSel.includes(app.slug);
                return (
                  <div
                    key={app.slug}
                    className={`flex items-center rounded-lg border transition-colors ${
                      ativo
                        ? "border-accent-gold bg-accent-gold/15"
                        : "border-white/15 bg-white/5 hover:border-white/30"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={saving}
                      aria-pressed={ativo}
                      onClick={() => toggleAplicacao(app.slug)}
                      className={`flex items-center gap-2 h-9 pl-3 pr-2 text-sm cursor-pointer ${
                        ativo ? "text-white font-bold" : "text-white/80 hover:text-white"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          ativo ? "bg-accent-gold border-accent-gold text-black" : "border-white/40"
                        }`}
                      >
                        {ativo && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span>{app.nome}</span>
                    </button>

                    <div className="flex items-center border-l border-white/10 pr-1 pl-0.5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => abrirEditarAplicacao(app)}
                        title={`Editar "${app.nome}"`}
                        aria-label={`Editar aplicação ${app.nome}`}
                        className="p-1.5 rounded text-white/45 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => abrirExcluirAplicacao(app)}
                        title={`Excluir "${app.nome}"`}
                        aria-label={`Excluir aplicação ${app.nome}`}
                        className="p-1.5 rounded text-white/45 hover:text-accent-red hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
              {aplicacoesFiltradas.length === 0 && (
                <p className="text-xs text-white/45 py-1">Nenhuma aplicação encontrada.</p>
              )}
            </div>

            {painelAtivo === "aplicacao" && (
              <div className="p-3.5 rounded-xl border border-accent-gold/30 bg-black/30 flex flex-col gap-3">
                {modoPainel === "delete" ? (
                  <>
                    <p className="text-xs text-white/80 leading-relaxed">
                      Excluir a aplicação <strong>{appNome}</strong>? Ela será removida de todas as peças que a
                      utilizam.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={confirmarAplicacao}
                        className="px-3 py-1.5 rounded-lg bg-accent-red hover:bg-red-700 text-xs font-bold text-white cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-white/70">Nome da aplicação</span>
                      <input
                        type="text"
                        value={appNome}
                        onChange={(e) => setAppNome(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            confirmarAplicacao();
                          }
                        }}
                        placeholder="Ex.: Rotativo"
                        className="bg-black/50 border border-white/20 rounded-lg px-3 h-9 text-sm text-white focus:outline-none focus:border-accent-gold"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={appGenerica}
                        onChange={(e) => setAppGenerica(e.target.checked)}
                        className="w-4 h-4 rounded border border-white/20 bg-black/40 accent-accent-gold"
                      />
                      Atende peças genéricas (peças sem aplicação definida também aparecem neste filtro)
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={fecharSubPainel}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={saving || !appNome.trim()}
                        onClick={confirmarAplicacao}
                        className="px-3 py-1.5 rounded-lg bg-accent-gold text-black text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-40"
                      >
                        {modoPainel === "create" ? "Criar aplicação" : "Salvar aplicação"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Rodapé fixo */}
        <div className="shrink-0 bg-[#1a1a1a] border-t border-white/10 px-6 py-4 flex flex-col gap-3">
          {erro && (
            <div className="rounded-xl border border-accent-red/40 bg-accent-red/10 px-4 py-2.5 text-sm text-red-200">
              {erro}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-accent-gold/90">
              {isDirty ? "Alterações não salvas" : ""}
            </span>

            <div className="flex items-center gap-3 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-5 h-11 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm text-white/85 transition-colors cursor-pointer disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 h-11 rounded-xl bg-accent-red hover:bg-red-700 text-white font-anton uppercase italic tracking-wider text-base flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-accent-red/20 cursor-pointer disabled:opacity-50"
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                Salvar Alterações
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function EditarPecaModal(props) {
  if (!props.peca) return null;
  return <EditarPecaModalInterno key={props.peca.id} {...props} />;
}
