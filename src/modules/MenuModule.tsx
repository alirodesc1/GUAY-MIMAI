import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit2,
  LayoutGrid,
  Layers,
  Plus,
  Table2,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { ComboItem, GuayMimaiDatabase, MenuCategory, MenuItem, PriceStatus } from '../types/fb';
import { ComputedComboMetrics, ComputedRecipeMetrics, formatEUR, formatPct, round2 } from '../engine/calculations';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { exportRowsToExcel } from '../utils/exporters';
import { ChimiDocUploadPanel } from '../components/ChimiDocUploadPanel';

export function MenuModule({
  db,
  recipeMetrics,
  comboMetrics,
  onUpdateDb,
  onOpenEscandallo,
}: {
  db: GuayMimaiDatabase;
  recipeMetrics: Record<string, ComputedRecipeMetrics>;
  comboMetrics: ComputedComboMetrics[];
  onUpdateDb: (updater: (prev: GuayMimaiDatabase) => GuayMimaiDatabase) => void;
  onOpenEscandallo: (menuItemId: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [catFilter, setCatFilter] = useState<'all' | MenuCategory>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddItem, setShowAddItem] = useState(false);
  const [showAddCombo, setShowAddCombo] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const [itemForm, setItemForm] = useState({
    name: '',
    description: '',
    category: 'Chimis' as MenuCategory,
    sellingPrice: '',
    preliminaryRecipeCost: '',
    priceStatus: 'confirmed' as PriceStatus,
    portionSize: '1 unidad',
    prepTimeMinutes: '7',
    allergens: '',
    notes: '',
  });

  const [editDraft, setEditDraft] = useState<{
    sellingPrice: string;
    preliminaryRecipeCost: string;
    priceStatus: PriceStatus;
    portionSize: string;
    prepTimeMinutes: string;
    available: boolean;
    description: string;
  }>({
    sellingPrice: '',
    preliminaryRecipeCost: '',
    priceStatus: 'confirmed',
    portionSize: '',
    prepTimeMinutes: '5',
    available: true,
    description: '',
  });

  const [comboForm, setComboForm] = useState({
    name: '',
    comboType: 'chimi_side_beverage' as ComboItem['comboType'],
    chimiId: 'menu-el-guay',
    sideId: 'menu-papas-fritas',
    beverageId: 'menu-chinola',
    comboSellingPrice: '',
  });

  const salesVolumeByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of db.salesRecords) {
      if (s.menuItemId) map.set(s.menuItemId, (map.get(s.menuItemId) ?? 0) + s.quantity);
    }
    return map;
  }, [db.salesRecords]);

  const visibleItems = useMemo(
    () => db.menuItems.filter((m) => catFilter === 'all' || m.category === catFilter),
    [db.menuItems, catFilter],
  );

  // Menu-wide profitability KPIs
  const menuSummary = useMemo(() => {
    const allMetrics = visibleItems.map((m) => recipeMetrics[m.id]).filter(Boolean);
    const completeItems = allMetrics.filter((r) => r.sellingPrice !== null && r.recipeCost !== null);
    const avgFoodCostPct =
      completeItems.length > 0
        ? round2(
            completeItems.reduce((s, r) => s + (r.foodCostPct ?? 0), 0) / completeItems.length,
          )
        : null;
    const avgMarginEur =
      completeItems.length > 0
        ? round2(
            completeItems.reduce((s, r) => s + (r.grossProfit ?? 0), 0) / completeItems.length,
          )
        : null;
    const avgMarginPct =
      completeItems.length > 0
        ? round2(
            completeItems.reduce((s, r) => s + (r.grossMarginPct ?? 0), 0) / completeItems.length,
          )
        : null;
    return {
      totalCount: visibleItems.length,
      completeCount: completeItems.length,
      avgFoodCostPct,
      avgMarginEur,
      avgMarginPct,
    };
  }, [visibleItems, recipeMetrics]);

  const updateItemInline = (
    itemId: string,
    patch: Partial<Pick<MenuItem, 'sellingPrice' | 'priceStatus' | 'preliminaryRecipeCost' | 'useDynamicIngredients' | 'available'>>,
  ) => {
    onUpdateDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) => (m.id === itemId ? { ...m, ...patch } : m)),
    }));
  };

  const startEdit = (item: MenuItem) => {
    setEditingId(item.id);
    setEditDraft({
      sellingPrice: item.sellingPrice !== null ? String(item.sellingPrice) : '',
      preliminaryRecipeCost: item.preliminaryRecipeCost !== null ? String(item.preliminaryRecipeCost) : '',
      priceStatus: item.priceStatus,
      portionSize: item.portionSize,
      prepTimeMinutes: String(item.prepTimeMinutes),
      available: item.available,
      description: item.description,
    });
  };

  const saveEdit = (itemId: string) => {
    onUpdateDb((prev) => ({
      ...prev,
      menuItems: prev.menuItems.map((m) =>
        m.id === itemId
          ? {
              ...m,
              sellingPrice: editDraft.sellingPrice === '' ? null : Number(editDraft.sellingPrice),
              preliminaryRecipeCost:
                editDraft.preliminaryRecipeCost === '' ? null : Number(editDraft.preliminaryRecipeCost),
              priceStatus: editDraft.priceStatus,
              portionSize: editDraft.portionSize,
              prepTimeMinutes: Number(editDraft.prepTimeMinutes) || 0,
              available: editDraft.available,
              description: editDraft.description,
            }
          : m,
      ),
    }));
    setEditingId(null);
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.name.trim()) return;
    const costVal = itemForm.preliminaryRecipeCost !== '' ? Number(itemForm.preliminaryRecipeCost) : null;
    const newItem: MenuItem = {
      id: `menu-${Date.now()}`,
      name: itemForm.name.trim(),
      description: itemForm.description.trim(),
      category: itemForm.category,
      sellingPrice: itemForm.sellingPrice ? Number(itemForm.sellingPrice) : null,
      priceStatus: itemForm.sellingPrice ? itemForm.priceStatus : 'to_configure',
      portionSize: itemForm.portionSize.trim() || '1 ración',
      prepTimeMinutes: Number(itemForm.prepTimeMinutes) || 5,
      allergens: itemForm.allergens
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      imageUrl:
        itemForm.category === 'Chimis'
          ? '/src/assets/images/chimi_el_guay_1796914600228.jpg'
          : itemForm.category === 'Sides'
          ? '/src/assets/images/yuca_tostones_side_1796914601603.jpg'
          : '/src/assets/images/dominican_beverages_bar_1796914601309.jpg',
      available: true,
      preliminaryRecipeCost: costVal,
      useDynamicIngredients: costVal === null,
      ingredients: [],
      versionHistory: [],
      notes: itemForm.notes.trim(),
    };
    onUpdateDb((prev) => ({ ...prev, menuItems: [...prev.menuItems, newItem] }));
    setItemForm({
      name: '',
      description: '',
      category: 'Chimis',
      sellingPrice: '',
      preliminaryRecipeCost: '',
      priceStatus: 'confirmed',
      portionSize: '1 unidad',
      prepTimeMinutes: '7',
      allergens: '',
      notes: '',
    });
    setShowAddItem(false);
  };

  const handleAddCombo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!comboForm.name.trim()) return;
    const ids: string[] = [comboForm.chimiId];
    if (comboForm.comboType === 'chimi_side' || comboForm.comboType === 'chimi_side_beverage') {
      ids.push(comboForm.sideId);
    }
    if (comboForm.comboType === 'chimi_beverage' || comboForm.comboType === 'chimi_side_beverage') {
      ids.push(comboForm.beverageId);
    }
    const newCombo: ComboItem = {
      id: `combo-${Date.now()}`,
      name: comboForm.name.trim(),
      comboType: comboForm.comboType,
      menuItemIds: ids.filter(Boolean),
      comboSellingPrice: comboForm.comboSellingPrice ? Number(comboForm.comboSellingPrice) : null,
      available: true,
    };
    onUpdateDb((prev) => ({ ...prev, combos: [...prev.combos, newCombo] }));
    setComboForm((f) => ({ ...f, name: '', comboSellingPrice: '' }));
    setShowAddCombo(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Gestión de Carta, PVP, Food Cost y Márgenes</h2>
          <p className="text-sm text-slate-600">
            Configure el PVP, coste de producto (Food Cost €) y margen bruto de cada artículo de la carta, o desglose ingredientes en Escandallos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                [
                  {
                    sheetName: 'Carta_PVP_Margenes',
                    rows: db.menuItems.map((m) => {
                      const rm = recipeMetrics[m.id];
                      return {
                        Producto: m.name,
                        Categoria: m.category,
                        PVP_EUR: m.sellingPrice ?? 'Por configurar',
                        Estado_Precio: m.priceStatus,
                        Food_Cost_EUR: rm?.recipeCost ?? 'Sin coste',
                        Food_Cost_Pct: rm?.foodCostPct ?? 'N/D',
                        Margen_Bruto_EUR: rm?.grossProfit ?? 'N/D',
                        Margen_Bruto_Pct: rm?.grossMarginPct ?? 'N/D',
                        Alergenos: m.allergens.join(', '),
                        Disponible: m.available ? 'Sí' : 'No',
                      };
                    }),
                  },
                ],
                'guay_mimai_carta_margenes.xlsx',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700"
          >
            <Download className="h-4 w-4" />
            Exportar Carta
          </button>
          <button
            type="button"
            onClick={() => setShowAddCombo((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Layers className="h-4 w-4" />
            Crear Combo
          </button>
          <button
            type="button"
            onClick={() => setShowAddItem((v) => !v)}
            className="inline-flex items-center gap-2 rounded-md bg-[#002D62] px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Añadir producto
          </button>
        </div>
      </div>

      {/* Document Upload Space for Chimi Unit Profitability */}
      <ChimiDocUploadPanel db={db} onUpdateDb={onUpdateDb} />

      {/* Menu Economics Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Artículos filtrados en carta</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {menuSummary.totalCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {menuSummary.completeCount} de {menuSummary.totalCount} con PVP y coste completos
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Food Cost Medio (%)</div>
          <div
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              menuSummary.avgFoodCostPct !== null &&
              menuSummary.avgFoodCostPct > db.businessConfig.alertThresholds.maxFoodCostPct
                ? 'text-[#CE1126]'
                : 'text-emerald-700'
            }`}
          >
            {formatPct(menuSummary.avgFoodCostPct)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Umbral objetivo: ≤ {db.businessConfig.alertThresholds.maxFoodCostPct}%
          </div>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
          <div className="text-xs text-[#002D62] font-medium">Margen Bruto Medio (€/ud)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#002D62]">
            {formatEUR(menuSummary.avgMarginEur)}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">PVP − Coste unitario de receta</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Margen Bruto Medio (%)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatPct(menuSummary.avgMarginPct)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Sobre artículos con PVP y coste</div>
        </div>
      </div>

      {/* View Mode + Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
          {[
            { id: 'all', label: `Todos (${db.menuItems.length})` },
            { id: 'Chimis', label: 'Chimis' },
            { id: 'Sides', label: 'Guarniciones' },
            { id: 'Beverages', label: 'Bebidas' },
            { id: 'Other', label: 'Otros' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCatFilter(t.id as typeof catFilter)}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                catFilter === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewMode === 'table' ? 'bg-white text-[#002D62] shadow-sm font-semibold' : 'text-slate-600'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Tabla PVP · Food Cost · Margen
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewMode === 'cards' ? 'bg-white text-[#002D62] shadow-sm font-semibold' : 'text-slate-600'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Tarjetas Visuales
          </button>
        </div>
      </div>

      {showAddItem && (
        <form onSubmit={handleAddItem} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Nuevo producto en carta</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              placeholder="Nombre del producto *"
              value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <select
              value={itemForm.category}
              onChange={(e) => setItemForm({ ...itemForm, category: e.target.value as MenuCategory })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="Chimis">Chimis</option>
              <option value="Sides">Guarniciones (Sides)</option>
              <option value="Beverages">Bebidas</option>
              <option value="Other">Otros</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="PVP (€) (vacío si pendiente)"
              value={itemForm.sellingPrice}
              onChange={(e) => setItemForm({ ...itemForm, sellingPrice: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Coste / Food Cost (€, opc.)"
              value={itemForm.preliminaryRecipeCost}
              onChange={(e) => setItemForm({ ...itemForm, preliminaryRecipeCost: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
            <input
              placeholder="Tamaño ración (ej. 180g)"
              value={itemForm.portionSize}
              onChange={(e) => setItemForm({ ...itemForm, portionSize: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              placeholder="Alérgenos separados por coma"
              value={itemForm.allergens}
              onChange={(e) => setItemForm({ ...itemForm, allergens: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:col-span-2"
            />
            <input
              placeholder="Descripción breve"
              value={itemForm.description}
              onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:col-span-3"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddItem(false)}
              className="rounded-md border border-slate-200 px-4 py-1.5 text-sm text-slate-600"
            >
              Cancelar
            </button>
            <button type="submit" className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white">
              Guardar producto
            </button>
          </div>
        </form>
      )}

      {showAddCombo && (
        <form onSubmit={handleAddCombo} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Configurar Combo Rentable</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              placeholder="Nombre del combo *"
              value={comboForm.name}
              onChange={(e) => setComboForm({ ...comboForm, name: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <select
              value={comboForm.comboType}
              onChange={(e) =>
                setComboForm({ ...comboForm, comboType: e.target.value as ComboItem['comboType'] })
              }
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="chimi_side">Chimi + Guarnición</option>
              <option value="chimi_beverage">Chimi + Bebida</option>
              <option value="chimi_side_beverage">Chimi + Guarnición + Bebida</option>
            </select>
            <select
              value={comboForm.chimiId}
              onChange={(e) => setComboForm({ ...comboForm, chimiId: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              {db.menuItems
                .filter((m) => m.category === 'Chimis')
                .map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
            </select>
            {comboForm.comboType !== 'chimi_beverage' && (
              <select
                value={comboForm.sideId}
                onChange={(e) => setComboForm({ ...comboForm, sideId: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                {db.menuItems
                  .filter((m) => m.category === 'Sides')
                  .map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
              </select>
            )}
            {comboForm.comboType !== 'chimi_side' && (
              <select
                value={comboForm.beverageId}
                onChange={(e) => setComboForm({ ...comboForm, beverageId: e.target.value })}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              >
                {db.menuItems
                  .filter((m) => m.category === 'Beverages')
                  .map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
              </select>
            )}
            <input
              type="number"
              step="0.01"
              min="0"
              required
              placeholder="PVP Combo (€) *"
              value={comboForm.comboSellingPrice}
              onChange={(e) => setComboForm({ ...comboForm, comboSellingPrice: e.target.value })}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddCombo(false)}
              className="rounded-md border border-slate-200 px-4 py-1.5 text-sm text-slate-600"
            >
              Cancelar
            </button>
            <button type="submit" className="rounded-md bg-[#002D62] px-4 py-1.5 text-sm font-medium text-white">
              Guardar Combo
            </button>
          </div>
        </form>
      )}

      {/* Primary View 1: Editable Table (PVP, Food Cost, Margin for every item) */}
      {viewMode === 'table' ? (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Matriz Editable de Carta: PVP, Food Cost y Margen por Producto
              </h3>
              <p className="text-xs text-slate-500">
                Edite directamente el PVP y el coste de cada artículo. Si el artículo tiene ingredientes en Escandallos, el coste se recalcula automáticamente desde sus proveedores.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Producto</th>
                  <th className="px-4 py-2.5 font-medium">Categoría</th>
                  <th className="px-4 py-2.5 font-medium text-right">PVP (€)</th>
                  <th className="px-4 py-2.5 font-medium">Estado PVP</th>
                  <th className="px-4 py-2.5 font-medium text-right">Food Cost (€)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Food Cost %</th>
                  <th className="px-4 py-2.5 font-medium text-right">Margen Bruto (€)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Margen %</th>
                  <th className="px-4 py-2.5 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleItems.map((item) => {
                  const rm = recipeMetrics[item.id];
                  const isDynamic =
                    item.useDynamicIngredients && item.ingredients.length > 0;
                  const fcHigh =
                    rm?.foodCostPct !== null &&
                    rm?.foodCostPct !== undefined &&
                    rm.foodCostPct > db.businessConfig.alertThresholds.maxFoodCostPct;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-[11px] text-slate-500">{item.portionSize}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{item.category}</td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="—"
                          value={item.sellingPrice ?? ''}
                          onChange={(e) => {
                            const val = e.target.value === '' ? null : Number(e.target.value);
                            updateItemInline(item.id, {
                              sellingPrice: val,
                              priceStatus: val !== null ? 'confirmed' : 'to_configure',
                            });
                          }}
                          className="w-24 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono text-sm font-semibold text-slate-900 focus:border-[#002D62] focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          value={item.priceStatus}
                          onChange={(e) =>
                            updateItemInline(item.id, {
                              priceStatus: e.target.value as PriceStatus,
                            })
                          }
                          className={`rounded border border-slate-200 bg-white px-2 py-1 text-xs ${
                            item.priceStatus === 'confirmed'
                              ? 'text-emerald-700 font-medium'
                              : item.priceStatus === 'to_confirm'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-500'
                          }`}
                        >
                          <option value="confirmed">Confirmado</option>
                          <option value="to_confirm">Por confirmar</option>
                          <option value="to_configure">Por configurar</option>
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {isDynamic ? (
                          <div className="inline-flex flex-col items-end">
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {formatEUR(rm?.recipeCost)}
                            </span>
                            <span className="text-[10px] text-emerald-700">
                              Dinámico ({item.ingredients.length} ing.)
                            </span>
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-end">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="—"
                              value={item.preliminaryRecipeCost ?? ''}
                              onChange={(e) => {
                                const val = e.target.value === '' ? null : Number(e.target.value);
                                updateItemInline(item.id, {
                                  preliminaryRecipeCost: val,
                                  useDynamicIngredients: false,
                                });
                              }}
                              className="w-24 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono text-sm text-slate-900 focus:border-[#002D62] focus:outline-none"
                            />
                            {item.preliminaryRecipeCost !== null && (
                              <span className="text-[10px] text-slate-400">Referencia directa</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                          rm?.foodCostPct === null || rm?.foodCostPct === undefined
                            ? 'text-slate-400'
                            : fcHigh
                            ? 'text-[#CE1126]'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatPct(rm?.foodCostPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-[#002D62]">
                        {formatEUR(rm?.grossProfit)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-800">
                        {formatPct(rm?.grossMarginPct)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => onOpenEscandallo(item.id)}
                          className="text-xs font-semibold text-[#002D62] hover:underline"
                        >
                          Escandallo →
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(item.id)}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Eliminar"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Visual Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleItems.map((item) => {
            const rm = recipeMetrics[item.id];
            const sold = salesVolumeByItem.get(item.id) ?? 0;
            const isEditing = editingId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-40 w-full bg-slate-100 overflow-hidden">
                    {item.imageUrl && !imgErrors[item.id] ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        onError={() => setImgErrors((prev) => ({ ...prev, [item.id]: true }))}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400">
                        <UtensilsCrossed className="h-8 w-8" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                      <div>
                        <div className="text-[11px] text-slate-200">
                          {item.category} · {item.portionSize}
                        </div>
                        <h3 className="text-lg font-bold leading-tight">{item.name}</h3>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-lg font-bold">
                          {item.sellingPrice !== null ? formatEUR(item.sellingPrice) : 'Configurar'}
                        </div>
                        {item.priceStatus !== 'confirmed' && (
                          <div className="text-[11px] text-amber-300 font-sans">
                            {item.priceStatus === 'to_confirm' ? 'PVP por confirmar' : 'PVP por configurar'}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 space-y-3">
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <textarea
                          rows={2}
                          value={editDraft.description}
                          onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                          className="w-full rounded border border-slate-300 px-2.5 py-1 text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-slate-500">PVP (€)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={editDraft.sellingPrice}
                              onChange={(e) => setEditDraft({ ...editDraft, sellingPrice: e.target.value })}
                              className="w-full rounded border border-slate-300 px-2 py-1 text-sm font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500">Coste / Food Cost (€)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={editDraft.preliminaryRecipeCost}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, preliminaryRecipeCost: e.target.value })
                              }
                              className="w-full rounded border border-slate-300 px-2 py-1 text-sm font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500">Estado precio</label>
                            <select
                              value={editDraft.priceStatus}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, priceStatus: e.target.value as PriceStatus })
                              }
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            >
                              <option value="confirmed">Confirmado</option>
                              <option value="to_confirm">Por confirmar</option>
                              <option value="to_configure">Por configurar</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500">Ración</label>
                            <input
                              value={editDraft.portionSize}
                              onChange={(e) => setEditDraft({ ...editDraft, portionSize: e.target.value })}
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={editDraft.available}
                            onChange={(e) => setEditDraft({ ...editDraft, available: e.target.checked })}
                          />
                          Disponible en carta
                        </label>
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-600"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            className="inline-flex items-center gap-1 rounded bg-[#002D62] px-2.5 py-1 text-xs font-medium text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Guardar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                        <div className="text-xs text-slate-500">
                          Prep: {item.prepTimeMinutes} min · Alérgenos:{' '}
                          {item.allergens.length > 0 ? item.allergens.join(', ') : 'Ninguno declarado'} ·{' '}
                          {sold} uds TPV
                        </div>
                        <div className="grid grid-cols-4 gap-2 border-t border-slate-100 pt-3 text-xs">
                          <div>
                            <div className="text-slate-500">Coste</div>
                            <div className="font-mono tabular-nums font-semibold text-slate-900">
                              {formatEUR(rm?.recipeCost)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Food Cost %</div>
                            <div
                              className={`font-mono tabular-nums font-semibold ${
                                rm?.foodCostPct && rm.foodCostPct > db.businessConfig.alertThresholds.maxFoodCostPct
                                  ? 'text-[#CE1126]'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {formatPct(rm?.foodCostPct)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Margen €</div>
                            <div className="font-mono tabular-nums font-bold text-[#002D62]">
                              {formatEUR(rm?.grossProfit)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Margen %</div>
                            <div className="font-mono tabular-nums font-semibold text-slate-900">
                              {formatPct(rm?.grossMarginPct)}
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {!isEditing && (
                  <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 bg-slate-50/70">
                    <button
                      type="button"
                      onClick={() => onOpenEscandallo(item.id)}
                      className="text-xs font-semibold text-[#002D62] hover:underline"
                    >
                      Abrir escandallo →
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="p-1 text-slate-500 hover:text-slate-900"
                        title="Editar"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(item.id)}
                        className="p-1 text-slate-400 hover:text-red-700"
                        title="Eliminar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Combos Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Combos configurados y rentabilidad</h3>
            <p className="text-xs text-slate-500">
              Cálculo automático de margen combinado, ahorro al cliente y Food Cost % sobre precio del combo.
            </p>
          </div>
        </div>
        {comboMetrics.length === 0 ? (
          <div className="px-5 py-6 text-sm text-slate-500 text-center">
            No hay combos creados aún. Pulse &ldquo;Crear Combo&rdquo; para combinar Chimi + Guarnición / Bebida.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Combo</th>
                  <th className="px-4 py-2.5 font-medium">Componentes</th>
                  <th className="px-4 py-2.5 font-medium text-right">Suma Carta</th>
                  <th className="px-4 py-2.5 font-medium text-right">PVP Combo</th>
                  <th className="px-4 py-2.5 font-medium text-right">Ahorro Cliente</th>
                  <th className="px-4 py-2.5 font-medium text-right">Coste Total</th>
                  <th className="px-4 py-2.5 font-medium text-right">Food Cost %</th>
                  <th className="px-4 py-2.5 font-medium text-right">Margen Bruto</th>
                  <th className="px-4 py-2.5 font-medium text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comboMetrics.map((c) => (
                  <tr key={c.comboId}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{c.name}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{c.itemNames.join(' + ')}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(c.alacarteTotalPrice)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatEUR(c.comboSellingPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                      {formatEUR(c.customerSavings)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatEUR(c.totalRecipeCost)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatPct(c.foodCostPct)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-[#002D62]">
                      {formatEUR(c.grossProfit)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDb((prev) => ({
                            ...prev,
                            combos: prev.combos.filter((x) => x.id !== c.comboId),
                          }))
                        }
                        className="text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleteId !== null}
        title="Eliminar producto de la carta"
        message="¿Confirma eliminar este producto de la carta y su escandallo?"
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) {
            onUpdateDb((prev) => ({
              ...prev,
              menuItems: prev.menuItems.filter((m) => m.id !== deleteId),
            }));
          }
          setDeleteId(null);
        }}
      />
    </div>
  );
}
