// app.js - Lógica del Dashboard de Gastos

// URL del Google Sheet público exportado en formato CSV
const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/1RwBCa3Qk18nWquxBYxfGVy7HX7N4_9i8nsl1F-omXi8/export?format=csv";
const LOCAL_CSV_PATH = `${import.meta.env.BASE_URL || './'}data.csv`;

// Estado global de la aplicación
const state = {
  rawTransactions: [],     // Datos originales limpios y categorizados
  filteredTransactions: [], // Datos filtrados por el usuario
  categories: [],          // Categorías únicas encontradas
  months: [],              // Meses únicos encontrados
  theme: 'dark',           // Tema activo
  
  // Estado de la tabla
  pagination: {
    currentPage: 1,
    pageSize: 25,
    totalPages: 1
  },
  sorting: {
    field: 'Fecha',
    direction: 'desc' // 'asc' o 'desc'
  },
  filters: {
    search: '',
    category: 'all',
    month: 'all'
  },
  
  // Referencias a los gráficos
  charts: {
    monthlyTrend: null,
    categories: null,
    topConcepts: null
  }
};

// ==========================================================================
// 1. Clasificación y Reglas de Categorización
// ==========================================================================
const CATEGORY_RULES = [
  {
    name: 'Supermercado',
    class: 'cat-supermercado',
    keywords: ['SAMS CLUB', 'SAMS', 'CLUB', 'AURRERA', 'WAL MART', 'WALMART', 'MEGA TLAQUEPAQUE', 'SORIANA', 'COSTCO', 'SUPERMERCADO', 'SUPER']
  },
  {
    name: 'Tienda de Conveniencia',
    class: 'cat-conveniencia',
    keywords: ['OXXO', '7 ELEVEN', '7-ELEVEN', 'SEVEN ELEVEN', 'MINISUPER', 'MINIUPER']
  },
  {
    name: 'Transporte / Viajes',
    class: 'cat-transporte',
    keywords: ['YANGO', 'DIDI CO', 'DIDI RIDE', 'UBER', 'ESTACION FERROCARRIL', 'ESTACION', 'TREN', 'BUS', 'AUTOBUS', 'CASETA', 'GASOLINERA', 'GASOL', 'PETROL', 'SERV LAS TORRES', 'MOTONOVA']
  },
  {
    name: 'Salud y Farmacia',
    class: 'cat-salud',
    keywords: ['FARM', 'FAR ', 'GUADALAJARA', 'SIMI', 'AHORRO', 'MEDIC', 'CONSULTORIO', 'CLINICA', 'DENTISTA', 'DR.', 'SALUD']
  },
  {
    name: 'Comida y Restaurantes',
    class: 'cat-comida',
    keywords: ['RAPPI', 'DIDIFOOD', 'EATS', 'SIZZLING', 'DOMINOS', 'KFC', 'STARBUCKS', 'BURGER', 'TACOS', 'RESTAURANT', 'CAFE', 'COMIDA', 'PIZZA', 'SUSHI', 'TAQUERIA', 'PLATTER']
  },
  {
    name: 'Servicios y Telecomunicaciones',
    class: 'cat-servicios',
    keywords: ['TELCEL', 'CFE', 'INTERNET', 'NETFLIX', 'SPOTIFY', 'PRIME', 'GOOGLE', 'SUSCRIPCI', 'CLARO', 'IZZI', 'TOTALPLAY', 'TELMEX', 'MEMBERSHIP']
  }
];

function getCategoryByConcept(concept) {
  const upperConcept = concept.toUpperCase();
  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (upperConcept.includes(kw)) {
        return rule;
      }
    }
  }
  return { name: 'Otros / Compras', class: 'cat-otros' };
}

// ==========================================================================
// 2. Inicialización de la Aplicación
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  setupEventListeners();
  loadDashboardData();
});

// Configuración inicial del tema
function initTheme() {
  const savedTheme = localStorage.getItem("theme");
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  state.theme = savedTheme || (systemDark ? 'dark' : 'light');
  document.documentElement.setAttribute("data-theme", state.theme);
  
  // React al cambio del sistema en tiempo real
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!localStorage.getItem("theme")) {
      state.theme = e.matches ? 'dark' : 'light';
      document.documentElement.setAttribute("data-theme", state.theme);
      updateChartThemes();
    }
  });
}

// Configurar los manejadores de eventos
function setupEventListeners() {
  // Theme Toggle Button
  document.getElementById("theme-toggle").addEventListener("click", toggleTheme);
  
  // Filter Inputs
  const searchInput = document.getElementById("filter-search");
  const categorySelect = document.getElementById("filter-category");
  const monthSelect = document.getElementById("filter-month");
  const btnReset = document.getElementById("btn-reset-filters");
  
  searchInput.addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    state.pagination.currentPage = 1;
    filterAndRender();
  });
  
  categorySelect.addEventListener("change", (e) => {
    state.filters.category = e.target.value;
    state.pagination.currentPage = 1;
    filterAndRender();
  });
  
  monthSelect.addEventListener("change", (e) => {
    state.filters.month = e.target.value;
    state.pagination.currentPage = 1;
    filterAndRender();
  });
  
  btnReset.addEventListener("click", resetFilters);
  
  // Table Page Size Selector
  document.getElementById("table-page-size").addEventListener("change", (e) => {
    state.pagination.pageSize = parseInt(e.target.value);
    state.pagination.currentPage = 1;
    renderTable();
  });
  
  // Pagination Buttons
  document.getElementById("btn-prev-page").addEventListener("click", () => {
    if (state.pagination.currentPage > 1) {
      state.pagination.currentPage--;
      renderTable();
    }
  });
  
  document.getElementById("btn-next-page").addEventListener("click", () => {
    if (state.pagination.currentPage < state.pagination.totalPages) {
      state.pagination.currentPage++;
      renderTable();
    }
  });
  
  // Table Sorting headers
  const headers = document.querySelectorAll(".expenses-table th.sortable");
  headers.forEach(header => {
    header.addEventListener("click", () => {
      const field = header.getAttribute("data-sort");
      if (state.sorting.field === field) {
        // Toggle direction
        state.sorting.direction = state.sorting.direction === 'asc' ? 'desc' : 'asc';
      } else {
        // New sort field
        state.sorting.field = field;
        state.sorting.direction = 'desc'; // default desc
      }
      
      // Update visual headers
      headers.forEach(h => h.classList.remove("active-sort"));
      header.classList.add("active-sort");
      
      // Toggle sorting icons
      const icons = document.querySelectorAll(".expenses-table th.sortable i");
      icons.forEach(i => i.setAttribute("data-lucide", "arrow-up-down"));
      
      const icon = header.querySelector("i");
      if (state.sorting.direction === 'asc') {
        icon.setAttribute("data-lucide", "arrow-up");
      } else {
        icon.setAttribute("data-lucide", "arrow-down");
      }
      lucide.createIcons();
      
      // Sort and Render
      sortTransactions();
      renderTable();
    });
  });
}

// Alternar entre temas claro/oscuro
function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute("data-theme", state.theme);
  localStorage.setItem("theme", state.theme);
  
  updateChartThemes();
}

// Re-renderizar gráficos con colores acordes al tema activo
function updateChartThemes() {
  const isDark = state.theme === 'dark';
  const textColor = isDark ? '#9ca3af' : '#6b7280';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
  
  Object.values(state.charts).forEach(chart => {
    if (chart) {
      if (chart.config.type === 'doughnut') {
        chart.options.plugins.legend.labels.color = textColor;
      } else {
        chart.options.scales.x.grid.color = gridColor;
        chart.options.scales.x.ticks.color = textColor;
        chart.options.scales.y.grid.color = gridColor;
        chart.options.scales.y.ticks.color = textColor;
        
        if (chart.options.plugins.legend) {
          chart.options.plugins.legend.labels.color = textColor;
        }
      }
      chart.update();
    }
  });
}

// ==========================================================================
// 3. Carga y Procesamiento de Datos
// ==========================================================================
async function loadDashboardData() {
  const syncStatus = document.getElementById("sync-status");
  const syncText = document.getElementById("sync-text");
  
  try {
    // 1. Intentar cargar desde el Sheets dinámico
    syncText.innerText = "Conectando con Sheets...";
    const response = await fetch(SHEET_CSV_URL);
    if (!response.ok) throw new Error("Google Sheets returned status " + response.status);
    
    const csvData = await response.text();
    parseCSV(csvData);
    
    // Configurar estado Sincronizado
    syncStatus.className = "sync-status status-live";
    syncText.innerText = "Sincronizado en vivo";
    syncStatus.setAttribute("title", "Datos actualizados desde Google Sheets");
    
  } catch (err) {
    console.warn("Fallo el fetch de Google Sheets. Usando fallback local.", err);
    
    // 2. Fallback a la base local
    try {
      syncText.innerText = "Cargando datos locales...";
      const response = await fetch(LOCAL_CSV_PATH);
      if (!response.ok) throw new Error("Local CSV not found");
      
      const csvData = await response.text();
      parseCSV(csvData);
      
      // Configurar estado de Fallback
      syncStatus.className = "sync-status status-fallback";
      syncText.innerText = "Carga local (offline)";
      syncStatus.setAttribute("title", "Usando datos locales de respaldo");
      
    } catch (localErr) {
      console.error("Fallo la carga del CSV local", localErr);
      syncStatus.className = "sync-status status-error";
      syncText.innerText = "Error de conexión";
      syncStatus.setAttribute("title", "No se pudieron obtener datos");
      
      // Mostrar estado vacío en la tabla
      showTableEmptyState();
    }
  }
}

// Parsear CSV usando PapaParse
function parseCSV(csvContent) {
  Papa.parse(csvContent, {
    header: true,
    skipEmptyLines: true,
    complete: function(results) {
      processTransactions(results.data);
    },
    error: function(err) {
      console.error("Error al parsear el CSV:", err);
      showTableEmptyState();
    }
  });
}

// Calcular el mes financiero (el ciclo inicia el 8 de cada mes)
function getFinancialMonth(dateObj) {
  if (!dateObj) return "Indefinido";
  
  const year = dateObj.getFullYear();
  const month = dateObj.getMonth(); // 0-indexed (0 = Enero, 11 = Diciembre)
  const day = dateObj.getDate();
  
  let targetYear = year;
  let targetMonth = month;
  
  // Si el día es menor al 8, pertenece al ciclo que inició el mes anterior
  if (day < 8) {
    targetMonth = month - 1;
    if (targetMonth < 0) {
      targetMonth = 11;
      targetYear = year - 1;
    }
  }
  
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;
}

// Limpiar y estructurar las transacciones
function processTransactions(rawList) {
  state.rawTransactions = rawList.map((item, idx) => {
    // Parsear Cantidad
    const cantClean = item['Cantidad'] ? item['Cantidad'].replace('$', '').replace(/,/g, '').trim() : "0";
    const amount = parseFloat(cantClean) || 0;
    
    // Parsear Fecha DD/MM/YYYY
    const dateStr = item['Fecha'] || "";
    let dateObj = null;
    if (dateStr) {
      const parts = dateStr.split('/');
      if (parts.length === 3) {
        // Año, Mes (0-indexed), Día
        dateObj = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
      }
    }
    
    // Clasificar Categoría
    const concept = item['Detalle/Concepto'] || "";
    const categoryInfo = getCategoryByConcept(concept);
    
    return {
      id: idx,
      fechaStr: dateStr,
      fechaObj: dateObj,
      concepto: concept,
      cantidad: amount,
      categoria: categoryInfo.name,
      categoriaClass: categoryInfo.class,
      mesFin: getFinancialMonth(dateObj)
    };
  });
  
  // Ordenar transacciones por fecha desc por defecto
  sortTransactions();
  
  // Extraer meses y categorías únicas para los filtros
  state.categories = [...new Set(state.rawTransactions.map(t => t.categoria))].sort();
  state.months = [...new Set(state.rawTransactions.map(t => t.mesFin))].sort().reverse();
  
  // Llenar selects de filtros
  populateFilterSelects();
  
  // Filtrar y Renderizar
  filterAndRender();
  
  // Inicializar Lucide Icons
  lucide.createIcons();
}

// Llenar las opciones de los filtros
function populateFilterSelects() {
  const catSelect = document.getElementById("filter-category");
  const monthSelect = document.getElementById("filter-month");
  
  // Limpiar opciones previas manteniendo la opción "all"
  catSelect.innerHTML = '<option value="all">Todas las categorías</option>';
  monthSelect.innerHTML = '<option value="all">Todos los meses</option>';
  
  state.categories.forEach(cat => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.innerText = cat;
    catSelect.appendChild(opt);
  });
  
  state.months.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m;
    opt.innerText = formatMonthString(m);
    monthSelect.appendChild(opt);
  });
}

// Formatear mes de YYYY-MM a "Mes YYYY" (ej: "Mayo 2026")
function formatMonthString(mStr) {
  if (!mStr || mStr === "Indefinido") return "Indefinido";
  const parts = mStr.split('-');
  if (parts.length !== 2) return mStr;
  
  const year = parts[0];
  const monthIdx = parseInt(parts[1]) - 1;
  const monthNames = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];
  
  return `${monthNames[monthIdx]} ${year}`;
}

// ==========================================================================
// 4. Filtrado y Ordenamiento
// ==========================================================================
function sortTransactions() {
  const { field, direction } = state.sorting;
  
  state.rawTransactions.sort((a, b) => {
    let comparison = 0;
    
    if (field === 'Fecha') {
      const timeA = a.fechaObj ? a.fechaObj.getTime() : 0;
      const timeB = b.fechaObj ? b.fechaObj.getTime() : 0;
      comparison = timeA - timeB;
    } else if (field === 'Detalle/Concepto') {
      comparison = a.concepto.localeCompare(b.concepto);
    } else if (field === 'Cantidad') {
      comparison = a.cantidad - b.cantidad;
    } else if (field === 'Categoria') {
      comparison = a.categoria.localeCompare(b.categoria);
    } else if (field === 'Mes Financiero') {
      comparison = a.mesFin.localeCompare(b.mesFin);
    }
    
    return direction === 'asc' ? comparison : -comparison;
  });
}

function filterAndRender() {
  const { search, category, month } = state.filters;
  
  // Habilitar o deshabilitar botón de reset
  const isFiltered = search !== '' || category !== 'all' || month !== 'all';
  document.getElementById("btn-reset-filters").disabled = !isFiltered;
  
  // Realizar filtrado
  state.filteredTransactions = state.rawTransactions.filter(item => {
    // Filtro por Búsqueda
    const matchesSearch = item.concepto.toLowerCase().includes(search.toLowerCase());
    
    // Filtro por Categoría
    const matchesCategory = category === 'all' || item.categoria === category;
    
    // Filtro por Mes
    const matchesMonth = month === 'all' || item.mesFin === month;
    
    return matchesSearch && matchesCategory && matchesMonth;
  });
  
  // Actualizar métricas agregadas basadas en datos filtrados
  updateMetrics();
  
  // Generar Insights basados en datos filtrados
  generateInsights();
  
  // Actualizar los gráficos
  updateCharts();
  
  // Renderizar la tabla (vuelve a la primera página)
  state.pagination.currentPage = 1;
  renderTable();
}

function resetFilters() {
  document.getElementById("filter-search").value = "";
  document.getElementById("filter-category").value = "all";
  document.getElementById("filter-month").value = "all";
  
  state.filters.search = "";
  state.filters.category = "all";
  state.filters.month = "all";
  
  filterAndRender();
}

// ==========================================================================
// 5. Cálculo de Métricas (KPIs)
// ==========================================================================
function updateMetrics() {
  const list = state.filteredTransactions;
  const count = list.length;
  
  // Gasto Total
  const totalSpend = list.reduce((sum, item) => sum + item.cantidad, 0);
  document.getElementById("val-total-spend").innerText = formatCurrency(totalSpend);
  document.getElementById("val-total-count").innerText = `${count.toLocaleString('es-MX')} transacciones`;
  
  // Promedio Mensual
  // Agrupar todos los gastos por mes
  const spendByMonth = {};
  list.forEach(item => {
    spendByMonth[item.mesFin] = (spendByMonth[item.mesFin] || 0) + item.cantidad;
  });
  const monthsCount = Object.keys(spendByMonth).length || 1;
  const averageSpend = totalSpend / monthsCount;
  document.getElementById("val-avg-spend").innerText = formatCurrency(averageSpend);
  document.getElementById("val-active-months").innerText = `${monthsCount} mes(es) filtrado(s)`;
  
  // Último Mes y Comparación MoM
  // Buscamos el último mes en los datos filtrados
  const filteredMonths = Object.keys(spendByMonth).sort();
  const latestMonth = filteredMonths[filteredMonths.length - 1] || "";
  const prevMonth = filteredMonths[filteredMonths.length - 2] || "";
  
  if (latestMonth) {
    const latestMonthName = formatMonthString(latestMonth);
    document.getElementById("lbl-latest-month").innerText = `Mes Reciente (${latestMonthName})`;
    
    const latestSpend = spendByMonth[latestMonth];
    document.getElementById("val-latest-spend").innerText = formatCurrency(latestSpend);
    
    if (prevMonth) {
      const prevSpend = spendByMonth[prevMonth];
      if (prevSpend > 0) {
        const changePct = ((latestSpend - prevSpend) / prevSpend) * 100;
        const compareEl = document.getElementById("val-latest-compare");
        
        if (changePct > 0) {
          compareEl.className = "metric-sub trend-negative";
          compareEl.innerHTML = `<i data-lucide="trending-up"></i> +${changePct.toFixed(1)}% vs mes anterior`;
        } else if (changePct < 0) {
          compareEl.className = "metric-sub trend-positive";
          compareEl.innerHTML = `<i data-lucide="trending-down"></i> ${changePct.toFixed(1)}% vs mes anterior`;
        } else {
          compareEl.className = "metric-sub trend-neutral";
          compareEl.innerHTML = `<i data-lucide="minus"></i> Sin cambios vs mes anterior`;
        }
      } else {
        document.getElementById("val-latest-compare").innerText = "Sin datos de mes anterior";
      }
    } else {
      document.getElementById("val-latest-compare").innerText = "Sin datos históricos suficientes";
    }
  } else {
    document.getElementById("lbl-latest-month").innerText = "Último Mes";
    document.getElementById("val-latest-spend").innerText = "$0.00";
    document.getElementById("val-latest-compare").innerText = "Sin transacciones";
  }
  
  // Mayor Categoría
  const spendByCategory = {};
  list.forEach(item => {
    spendByCategory[item.categoria] = (spendByCategory[item.categoria] || 0) + item.cantidad;
  });
  
  let topCategoryName = "Ninguna";
  let topCategoryValue = 0;
  
  Object.entries(spendByCategory).forEach(([cat, val]) => {
    if (val > topCategoryValue) {
      topCategoryValue = val;
      topCategoryName = cat;
    }
  });
  
  document.getElementById("val-top-category").innerText = topCategoryName;
  document.getElementById("val-top-category-spend").innerText = `${formatCurrency(topCategoryValue)} en total`;
  
  lucide.createIcons();
}

function formatCurrency(num) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN'
  }).format(num);
}

// ==========================================================================
// 6. Generación de Insights Dinámicos
// ==========================================================================
function generateInsights() {
  const container = document.getElementById("insights-container");
  const list = state.filteredTransactions;
  
  if (list.length === 0) {
    container.innerHTML = `
      <div class="insight-item loading-placeholder">
        <p>No hay datos suficientes con los filtros actuales para generar observaciones.</p>
      </div>
    `;
    return;
  }
  
  const insights = [];
  
  // 1. Gasto individual más alto
  const highestExpense = [...list].sort((a, b) => b.cantidad - a.cantidad)[0];
  if (highestExpense) {
    insights.push({
      title: "Transacción Más Alta",
      desc: `El gasto individual más alto registrado es de **${formatCurrency(highestExpense.cantidad)}** en **${highestExpense.concepto}** el día ${highestExpense.fechaStr}.`,
      icon: "alert-circle",
      class: "cat-salud"
    });
  }
  
  // 2. Mayor Frecuencia (Concepto más repetido)
  const frequencyMap = {};
  list.forEach(t => {
    // Agrupar por base del concepto (ej: OXXO en lugar de cada sucursal individual para mejor insight)
    let baseConcept = t.concepto.toUpperCase();
    if (baseConcept.includes('OXXO')) baseConcept = 'OXXO';
    else if (baseConcept.includes('SAMS')) baseConcept = "SAM'S CLUB";
    else if (baseConcept.includes('WAL MART') || baseConcept.includes('WALMART')) baseConcept = 'WALMART';
    else if (baseConcept.includes('FARM GUADALAJARA') || baseConcept.includes('FARMACIA GUADALAJARA')) baseConcept = 'FARMACIAS GUADALAJARA';
    else if (baseConcept.includes('YANGO')) baseConcept = 'YANGO';
    else if (baseConcept.includes('ESTACION FERROCARRIL')) baseConcept = 'ESTACION FERROCARRIL';
    
    frequencyMap[baseConcept] = (frequencyMap[baseConcept] || 0) + 1;
  });
  
  let topFreqConcept = "";
  let topFreqCount = 0;
  Object.entries(frequencyMap).forEach(([con, count]) => {
    if (count > topFreqCount) {
      topFreqCount = count;
      topFreqConcept = con;
    }
  });
  
  if (topFreqCount > 1) {
    insights.push({
      title: "Hábito Frecuente",
      desc: `Tu lugar de compra más recurrente es **${topFreqConcept}** con **${topFreqCount} compras** en total.`,
      icon: "refresh-cw",
      class: "cat-conveniencia"
    });
  }
  
  // 3. Distribución del fin de semana vs entre semana
  let weekdaySpend = 0;
  let weekendSpend = 0;
  list.forEach(t => {
    if (t.fechaObj) {
      const day = t.fechaObj.getDay(); // 0 is Sunday, 6 is Saturday
      if (day === 0 || day === 6) {
        weekendSpend += t.cantidad;
      } else {
        weekdaySpend += t.cantidad;
      }
    }
  });
  
  const total = weekdaySpend + weekendSpend;
  if (total > 0) {
    const weekendPct = (weekendSpend / total) * 100;
    if (weekendPct > 40) {
      insights.push({
        title: "Gasto de Fin de Semana",
        desc: `El **${weekendPct.toFixed(0)}%** de tu presupuesto (${formatCurrency(weekendSpend)}) se gasta durante sábados y domingos.`,
        icon: "party-popper",
        class: "cat-comida"
      });
    } else {
      const weekdayPct = (weekdaySpend / total) * 100;
      insights.push({
        title: "Gasto en Días Hábiles",
        desc: `El **${weekdayPct.toFixed(0)}%** de tus gastos ocurre de lunes a viernes (${formatCurrency(weekdaySpend)}).`,
        icon: "briefcase",
        class: "cat-transporte"
      });
    }
  }
  
  // Renderizar insights
  container.innerHTML = "";
  insights.forEach(ins => {
    const item = document.createElement("div");
    item.className = `insight-item`;
    // Aplicar estilo de borde izquierdo según la clase
    if (ins.class === 'cat-salud') item.style.borderLeftColor = 'var(--color-danger)';
    else if (ins.class === 'cat-conveniencia') item.style.borderLeftColor = 'var(--color-warning)';
    else if (ins.class === 'cat-comida') item.style.borderLeftColor = '#ec4899';
    else if (ins.class === 'cat-transporte') item.style.borderLeftColor = 'var(--color-info)';
    
    // Convertir markdown simple a negritas en el texto
    const cleanedDesc = ins.desc.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    item.innerHTML = `
      <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem;">
        <i data-lucide="${ins.icon}" style="width: 16px; height: 16px; color: var(--color-primary);"></i>
        <span class="insight-title">${ins.title}</span>
      </div>
      <p class="insight-desc">${cleanedDesc}</p>
    `;
    container.appendChild(item);
  });
  
  lucide.createIcons();
}

// ==========================================================================
// 7. Renderizado de Gráficos (Chart.js)
// ==========================================================================
function updateCharts() {
  const list = state.filteredTransactions;
  const isDark = state.theme === 'dark';
  const textColor = isDark ? '#9ca3af' : '#6b7280';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
  
  // 7.1 Gráfico 1: Tendencia Mensual (Historial)
  // Agrupar y sumar por mes financiero
  const monthlyData = {};
  list.forEach(t => {
    monthlyData[t.mesFin] = (monthlyData[t.mesFin] || 0) + t.cantidad;
  });
  
  // Ordenar los meses cronológicamente para el gráfico
  const sortedMonths = Object.keys(monthlyData).sort();
  const sortedValues = sortedMonths.map(m => monthlyData[m]);
  const sortedLabels = sortedMonths.map(m => formatMonthString(m));
  
  if (state.charts.monthlyTrend) {
    state.charts.monthlyTrend.data.labels = sortedLabels;
    state.charts.monthlyTrend.data.datasets[0].data = sortedValues;
    state.charts.monthlyTrend.update();
  } else {
    const ctx = document.getElementById("chart-monthly-trend").getContext("2d");
    state.charts.monthlyTrend = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: sortedLabels,
        datasets: [{
          label: 'Gasto Mensual ($)',
          data: sortedValues,
          backgroundColor: 'rgba(99, 102, 241, 0.75)',
          borderColor: '#6366f1',
          borderWidth: 1.5,
          borderRadius: 4,
          hoverBackgroundColor: 'rgba(79, 70, 229, 0.9)',
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                return `Gasto: ${formatCurrency(context.parsed.y)}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: { color: textColor, font: { family: 'Inter' } }
          },
          y: {
            grid: { color: gridColor },
            ticks: { 
              color: textColor,
              font: { family: 'Inter' },
              callback: function(value) {
                return '$' + value;
              }
            }
          }
        }
      }
    });
  }

  // 7.2 Gráfico 2: Distribución por Categorías
  const categoryData = {};
  list.forEach(t => {
    categoryData[t.categoria] = (categoryData[t.categoria] || 0) + t.cantidad;
  });
  
  // Mapear a colores de diseño consistentes
  const catColorMap = {
    'Supermercado': '#10b981',        // Emerald
    'Tienda de Conveniencia': '#f59e0b', // Amber
    'Transporte / Viajes': '#3b82f6',     // Blue
    'Salud y Farmacia': '#ef4444',       // Rose
    'Comida y Restaurantes': '#ec4899',   // Pink
    'Servicios y Telecomunicaciones': '#8b5cf6', // Violet
    'Otros / Compras': '#6b7280'        // Gray
  };
  
  const catLabels = Object.keys(categoryData);
  const catValues = Object.values(categoryData);
  const catColors = catLabels.map(l => catColorMap[l] || '#6b7280');
  
  if (state.charts.categories) {
    state.charts.categories.data.labels = catLabels;
    state.charts.categories.data.datasets[0].data = catValues;
    state.charts.categories.data.datasets[0].backgroundColor = catColors;
    state.charts.categories.update();
  } else {
    const ctx = document.getElementById("chart-categories").getContext("2d");
    state.charts.categories = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: catLabels,
        datasets: [{
          data: catValues,
          backgroundColor: catColors,
          borderWidth: isDark ? 2 : 1,
          borderColor: isDark ? '#111827' : '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color: textColor,
              font: { family: 'Inter', size: 11 },
              padding: 15
            }
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const value = context.parsed;
                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                const pct = ((value / total) * 100).toFixed(1);
                return ` ${context.label}: ${formatCurrency(value)} (${pct}%)`;
              }
            }
          }
        },
        cutout: '65%'
      }
    });
  }

  // 7.3 Gráfico 3: Top 10 Conceptos más Caros
  // Agrupar por concepto y sumar (o ver transacciones individuales, pero agrupar por concepto da mejor insight)
  const conceptSpend = {};
  list.forEach(t => {
    conceptSpend[t.concepto] = (conceptSpend[t.concepto] || 0) + t.cantidad;
  });
  
  // Convertir a array, ordenar desc, y tomar top 10
  const topConcepts = Object.entries(conceptSpend)
    .map(([name, val]) => ({ name, val }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 10);
  
  const conceptLabels = topConcepts.map(c => c.name.length > 22 ? c.name.slice(0, 22) + '...' : c.name);
  const conceptValues = topConcepts.map(c => c.val);
  
  if (state.charts.topConcepts) {
    state.charts.topConcepts.data.labels = conceptLabels;
    state.charts.topConcepts.data.datasets[0].data = conceptValues;
    state.charts.topConcepts.update();
  } else {
    const ctx = document.getElementById("chart-top-concepts").getContext("2d");
    state.charts.topConcepts = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: conceptLabels,
        datasets: [{
          label: 'Monto Acumulado ($)',
          data: conceptValues,
          backgroundColor: 'rgba(139, 92, 246, 0.75)', // Violeta
          borderColor: '#8b5cf6',
          borderWidth: 1.5,
          borderRadius: 4,
          hoverBackgroundColor: 'rgba(109, 40, 217, 0.9)'
        }]
      },
      options: {
        indexAxis: 'y', // Gráfico Horizontal
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function(context) {
                return `Total: ${formatCurrency(context.parsed.x)}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: { 
              color: textColor, 
              font: { family: 'Inter' },
              callback: function(value) {
                return '$' + value;
              }
            }
          },
          y: {
            grid: { display: false },
            ticks: { color: textColor, font: { family: 'Inter', size: 10 } }
          }
        }
      }
    });
  }
}

// ==========================================================================
// 8. Renderizado de la Tabla & Paginación
// ==========================================================================
function renderTable() {
  const tbody = document.getElementById("table-body");
  const list = state.filteredTransactions;
  const count = list.length;
  
  // Actualizar contador superior de resultados
  const countBadge = document.getElementById("table-results-count");
  if (count === state.rawTransactions.length) {
    countBadge.innerText = `${count.toLocaleString('es-MX')} registros en total`;
  } else {
    countBadge.innerText = `Mostrando ${count.toLocaleString('es-MX')} de ${state.rawTransactions.length.toLocaleString('es-MX')} registros`;
  }
  
  if (count === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="table-empty">
          <div class="empty-state-container">
            <i data-lucide="info"></i>
            <strong>No se encontraron transacciones</strong>
            <p>Prueba ajustando los filtros de búsqueda o categoría.</p>
          </div>
        </td>
      </tr>
    `;
    document.getElementById("btn-prev-page").disabled = true;
    document.getElementById("btn-next-page").disabled = true;
    document.getElementById("pagination-pages").innerHTML = "";
    lucide.createIcons();
    return;
  }
  
  // Calcular paginación
  const { currentPage, pageSize } = state.pagination;
  const totalPages = Math.ceil(count / pageSize);
  state.pagination.totalPages = totalPages;
  
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, count);
  const pageItems = list.slice(startIndex, endIndex);
  
  // Renderizar filas
  tbody.innerHTML = "";
  pageItems.forEach(item => {
    const row = document.createElement("tr");
    
    row.innerHTML = `
      <td style="font-weight: 500;">${item.fechaStr}</td>
      <td style="font-weight: 600; font-size: 0.85rem;">${item.concepto}</td>
      <td class="text-right" style="font-family: monospace; font-weight: 700; font-size: 0.95rem;">
        ${formatCurrency(item.cantidad)}
      </td>
      <td>
        <span class="category-pill ${item.categoriaClass}">${item.categoria}</span>
      </td>
      <td style="color: var(--text-muted); font-size: 0.85rem;">${formatMonthString(item.mesFin)}</td>
    `;
    
    tbody.appendChild(row);
  });
  
  // Renderizar botones de paginación
  renderPaginationControls();
  
  // Habilitar/Deshabilitar botones de navegación
  document.getElementById("btn-prev-page").disabled = currentPage === 1;
  document.getElementById("btn-next-page").disabled = currentPage === totalPages;
  
  lucide.createIcons();
}

function showTableEmptyState() {
  const tbody = document.getElementById("table-body");
  tbody.innerHTML = `
    <tr>
      <td colspan="5" class="table-empty">
        <div class="empty-state-container">
          <i data-lucide="alert-triangle" style="color: var(--color-danger);"></i>
          <strong>Error de carga de datos</strong>
          <p>No se pudieron procesar las transacciones de gastos.</p>
        </div>
      </td>
    </tr>
  `;
  lucide.createIcons();
}

// Renderizar los controles de número de páginas
function renderPaginationControls() {
  const container = document.getElementById("pagination-pages");
  container.innerHTML = "";
  
  const { currentPage, totalPages } = state.pagination;
  
  // Rangos de visualización de páginas (máximo 5 botones)
  const range = 2; // Páginas a la izquierda y derecha de la actual
  let startPage = Math.max(1, currentPage - range);
  let endPage = Math.min(totalPages, currentPage + range);
  
  // Ajuste si estamos al inicio o final
  if (currentPage <= range) {
    endPage = Math.min(totalPages, 1 + range * 2);
  }
  if (currentPage > totalPages - range) {
    startPage = Math.max(1, totalPages - range * 2);
  }
  
  // Primera página
  if (startPage > 1) {
    addPageButton(1);
    if (startPage > 2) {
      addEllipsis();
    }
  }
  
  // Páginas intermedias
  for (let i = startPage; i <= endPage; i++) {
    addPageButton(i);
  }
  
  // Última página
  if (endPage < totalPages) {
    if (endPage < totalPages - 1) {
      addEllipsis();
    }
    addPageButton(totalPages);
  }
  
  function addPageButton(pageNumber) {
    const btn = document.createElement("button");
    btn.className = `page-btn ${pageNumber === currentPage ? 'active' : ''}`;
    btn.innerText = pageNumber;
    btn.addEventListener("click", () => {
      state.pagination.currentPage = pageNumber;
      renderTable();
    });
    container.appendChild(btn);
  }
  
  function addEllipsis() {
    const span = document.createElement("span");
    span.className = "pagination-ellipsis";
    span.innerText = "...";
    container.appendChild(span);
  }
}
