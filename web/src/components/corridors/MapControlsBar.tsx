import React from 'react';
import { Fuel, Zap } from 'lucide-react';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';
import { RangeInput } from '../common/RangeSlider';
import type { CoverageRadiusMode } from '../../lib/utils/geo';

const AUTONOMY_PRESETS = [
  { id: 'bev', label: 'Elétrico BEV', km: 350 },
  { id: 'bio-gnc', label: 'Biometano Bio-GNC', km: 650 },
] as const;

interface MapControlsBarProps {
  showBiomethaneCng: boolean;
  onShowBiomethaneCngChange: (checked: boolean) => void;
  showElectricHpc: boolean;
  onShowElectricHpcChange: (checked: boolean) => void;
  onlyHighFlowTruckReady: boolean;
  onOnlyHighFlowTruckReadyChange: (checked: boolean) => void;
  onlySelectedCorridorStations: boolean;
  onOnlySelectedCorridorStationsChange: (checked: boolean) => void;
  autonomyKm: number;
  onAutonomyKmChange: (km: number) => void;
  radiusMode: CoverageRadiusMode;
  onRadiusModeChange: (mode: CoverageRadiusMode) => void;
}

export const MapControlsBar: React.FC<MapControlsBarProps> = ({
  showBiomethaneCng,
  onShowBiomethaneCngChange,
  showElectricHpc,
  onShowElectricHpcChange,
  onlyHighFlowTruckReady,
  onOnlyHighFlowTruckReadyChange,
  onlySelectedCorridorStations,
  onOnlySelectedCorridorStationsChange,
  autonomyKm,
  onAutonomyKmChange,
  radiusMode,
  onRadiusModeChange,
}) => {
  return (
    <div className="bg-base-200/45 border-base-300/60 grid grid-cols-1 gap-4 rounded-xl border p-3.5 lg:grid-cols-12">
      <div className="space-y-2 lg:col-span-5">
        <div className="text-base-content/75 text-xs font-bold tracking-wider uppercase">
          Redes no Mapa
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${FUEL_THEME.biometano.chipClass}`}
          >
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-primary"
              checked={showBiomethaneCng}
              onChange={(e) => onShowBiomethaneCngChange(e.target.checked)}
            />
            <Fuel
              className={`h-3.5 w-3.5 ${FUEL_THEME.biometano.iconClass}`}
              aria-hidden="true"
            />
            <span>GNV / Biometano</span>
          </label>

          <label
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${FUEL_THEME.eletrico.chipClass}`}
          >
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-primary"
              checked={showElectricHpc}
              onChange={(e) => onShowElectricHpcChange(e.target.checked)}
            />
            <Zap
              className={`h-3.5 w-3.5 ${FUEL_THEME.eletrico.iconClass}`}
              aria-hidden="true"
            />
            <span>Eletropostos HPC (&gt;150 kW)</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
          <label className="text-base-content/80 inline-flex cursor-pointer items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-primary"
              checked={onlyHighFlowTruckReady}
              onChange={(e) => onOnlyHighFlowTruckReadyChange(e.target.checked)}
            />
            <span>Apenas alta vazão / pesados</span>
          </label>

          <label className="text-base-content/80 inline-flex cursor-pointer items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-primary"
              checked={onlySelectedCorridorStations}
              onChange={(e) => onOnlySelectedCorridorStationsChange(e.target.checked)}
            />
            <span>Apenas pontos do eixo selecionado</span>
          </label>
        </div>
      </div>

      <div className="space-y-2 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <label
              htmlFor="autonomy-slider"
              className="text-base-content/75 text-xs font-bold tracking-wider uppercase"
            >
              Autonomia
            </label>
            <span className="text-primary font-mono font-bold">
              {formatNumber(autonomyKm, 0)} km
            </span>
          </div>

          <div
            className="join"
            role="group"
            aria-label="Modo de cálculo do raio de cobertura"
          >
            <button
              type="button"
              onClick={() => onRadiusModeChange('half')}
              aria-pressed={radiusMode === 'half'}
              className={`join-item btn btn-xs ${
                radiusMode === 'half' ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
              title="Raio = Autonomia / 2 (margem segura / ida e volta)"
            >
              Raio ½ ({formatNumber(autonomyKm / 2, 0)} km)
            </button>
            <button
              type="button"
              onClick={() => onRadiusModeChange('full')}
              aria-pressed={radiusMode === 'full'}
              className={`join-item btn btn-xs ${
                radiusMode === 'full' ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
              title="Raio = 1× Autonomia (salto contínuo entre postos)"
            >
              1× ({formatNumber(autonomyKm, 0)} km)
            </button>
          </div>
        </div>

        <RangeInput
          id="autonomy-slider"
          min={200}
          max={1500}
          step={50}
          value={autonomyKm}
          onChange={onAutonomyKmChange}
        />

        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Predefinições de autonomia"
        >
          {AUTONOMY_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={autonomyKm === preset.km}
              onClick={() => onAutonomyKmChange(preset.km)}
              className={`btn btn-xs ${
                autonomyKm === preset.km ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              {preset.label} ({formatNumber(preset.km, 0)} km)
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
