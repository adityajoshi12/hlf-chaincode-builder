import { useState } from 'react';
import { Search, ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { useTheme } from '../ThemeContext';

export default function BlockPalette({ blocks, categories, onAddBlock }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState({});

  const query = search.trim().toLowerCase();

  const toggleCategory = (catId) => {
    setCollapsed((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const handleDragStart = (e, blockId) => {
    e.dataTransfer.setData('application/hlf-block', blockId);
    e.dataTransfer.setData('blockId', blockId);
    e.dataTransfer.effectAllowed = 'move';
  };

  return (
    <aside
      className={`w-64 flex-shrink-0 flex flex-col border-r overflow-hidden ${
        isDark ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-gray-100 border-gray-200 text-gray-900'
      }`}
    >
      {/* Palette Header + Search */}
      <div className={`p-3 border-b ${isDark ? 'border-gray-700' : 'border-gray-200'}`}>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-bold text-sm tracking-tight">Chaincode Blocks</h2>
          <span className={`text-[10px] px-1.5 py-0.5 rounded ${isDark ? 'bg-gray-700 text-gray-400' : 'bg-gray-200 text-gray-600'}`}>
            {blocks.length}
          </span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter blocks or APIs..."
            className={`w-full pl-8 pr-2 py-1.5 text-xs rounded-md border focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
              isDark
                ? 'bg-gray-900 border-gray-700 text-gray-100 placeholder-gray-500'
                : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400'
            }`}
          />
        </div>
      </div>

      {/* Categories & Draggable Blocks */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {categories.map((category) => {
          const catBlocks = blocks.filter((b) => {
            if (b.category !== category.id) return false;
            if (!query) return true;
            return (
              b.name.toLowerCase().includes(query) ||
              b.description.toLowerCase().includes(query) ||
              b.fabricApi.toLowerCase().includes(query)
            );
          });

          if (catBlocks.length === 0) return null;
          const isCollapsed = !query && Boolean(collapsed[category.id]);

          return (
            <div key={category.id}>
              <button
                type="button"
                onClick={() => toggleCategory(category.id)}
                className={`w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider mb-1.5 px-1 py-0.5 rounded ${
                  isDark ? 'text-gray-400 hover:text-gray-200' : 'text-gray-600 hover:text-gray-900'
                }`}
                title={category.description}
              >
                <span>{category.name}</span>
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {!isCollapsed && (
                <div className="space-y-1.5">
                  {catBlocks.map((block) => (
                    <div
                      key={block.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, block.id)}
                      onClick={() => onAddBlock(block.id)}
                      title={`${block.description}\n\nDrag onto canvas or click to add.`}
                      className={`group flex items-center justify-between ${block.color} text-white px-2.5 py-2 rounded-md cursor-grab active:cursor-grabbing shadow-sm hover:brightness-110 transition-all`}
                    >
                      <div className="min-w-0 pr-1">
                        <div className="text-xs font-semibold leading-tight truncate">{block.name}</div>
                        <div className="text-[10px] text-white/75 font-mono truncate">{block.fabricApi}</div>
                      </div>
                      <Plus className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 flex-shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div
        className={`px-3 py-2 text-[11px] border-t ${
          isDark ? 'border-gray-700 text-gray-400 bg-gray-800/50' : 'border-gray-200 text-gray-500 bg-gray-50'
        }`}
      >
        Drag or click any block to add. Connect handles to wire guards &amp; events.
      </div>
    </aside>
  );
}
