/**
 * Retorna o estilo CSS (cores de fundo, texto e borda) correspondente
 * a cada Tipo de peça (Gaxeta, Raspador, Conjunto...).
 *
 * As cores vêm da tabela `categorias` carregada pelo DatabaseService.
 *
 * @param {string} tipo - O Tipo da peça.
 * @returns {object} Objeto com estilos CSS aplicáveis.
 */
import DatabaseService from "../services/DatabaseService";

export const getTipoBadgeStyle = (tipo) => {
  const badge = DatabaseService.getBadgeByTipo(tipo);
  return {
    backgroundColor: badge.bg,
    color: badge.text,
    borderColor: badge.border,
  };
};
