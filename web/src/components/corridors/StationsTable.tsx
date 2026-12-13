import React from 'react';
import { getSource } from '../../lib/data/sources';
import { FUEL_THEME } from '../../lib/theme/fuels';
import type { FuelStation } from '../../lib/types/catalogs';
import { formatNumber } from '../../lib/utils/format';

interface StationsTableProps {
  visible: boolean;
  availableUfs: string[];
  selectedUf: string;
  onSelectUf: (uf: string) => void;
  stations: FuelStation[];
}

export const StationsTable: React.FC<StationsTableProps> = ({
  visible,
  availableUfs,
  selectedUf,
  onSelectUf,
  stations,
}) => {
  return (
    <div key="table-panel" className={visible ? 'block space-y-3' : 'hidden'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-base-content/70 mr-1 text-xs">UF:</span>
          {availableUfs.map((uf) => (
            <button
              key={uf}
              type="button"
              onClick={() => onSelectUf(uf)}
              aria-pressed={selectedUf === uf}
              className={`btn btn-xs ${selectedUf === uf ? 'btn-primary' : 'btn-ghost'}`}
            >
              {uf}
            </button>
          ))}
        </div>
        <span className="text-base-content/70 text-xs">{stations.length} pontos</span>
      </div>

      <div className="border-base-300/70 overflow-x-auto rounded-lg border">
        <table className="table-xs sm:table-sm table-zebra table w-full">
          <caption className="sr-only">
            Lista de pontos rodoviários de abastecimento e recarga rápida
          </caption>
          <thead>
            <tr className="border-base-300/70 text-base-content/75 border-b text-xs font-semibold uppercase">
              <th scope="col">Ponto / Hub</th>
              <th scope="col">Tecnologia</th>
              <th scope="col">Rodovia</th>
              <th scope="col">Localização</th>
              <th scope="col">Especificação</th>
              <th scope="col">Status</th>
              <th scope="col">Fonte</th>
            </tr>
          </thead>
          <tbody>
            {stations.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-base-content/75 py-6 text-center text-xs">
                  Nenhum ponto encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              stations.map((st) => (
                <tr key={st.id} className="hover:bg-base-200/40">
                  <td className="text-xs font-semibold">
                    {st.name}
                    {st.operator_network && (
                      <span className="text-base-content/75 block text-xs font-normal">
                        {st.operator_network}
                      </span>
                    )}
                  </td>
                  <td className="text-xs whitespace-nowrap">
                    {st.technology === 'biomethane_cng' ? (
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${FUEL_THEME.biometano.badgeClass}`}
                      >
                        GNV / Biometano
                      </span>
                    ) : (
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${FUEL_THEME.eletrico.badgeClass}`}
                      >
                        HPC &gt;150 kW
                      </span>
                    )}
                  </td>
                  <td className="font-mono text-xs whitespace-nowrap">
                    {st.highway}
                    {st.km_marker != null ? ` km ${formatNumber(st.km_marker, 0)}` : ''}
                  </td>
                  <td className="text-xs whitespace-nowrap">
                    {st.city} / <span className="font-semibold">{st.state}</span>
                  </td>
                  <td className="text-base-content/80 text-xs">{st.capacity_spec}</td>
                  <td className="text-xs whitespace-nowrap">{st.status}</td>
                  <td className="text-xs whitespace-nowrap">
                    <span className="text-base-content/85 font-medium">
                      {getSource(st.source_id)?.publisher ?? st.source_id}
                    </span>{' '}
                    <span className="text-base-content/75 text-xs">({st.badge})</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
