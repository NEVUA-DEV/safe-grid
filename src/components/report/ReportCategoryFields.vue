<script setup>
import { useI18n } from '@/lib/i18n'

const props = defineProps({
  category: { type: String, required: true },
  details: { type: Object, required: true },
})

const emit = defineEmits(['patch'])
const { t } = useI18n()
const RTH_FACILITY_OPTS = ['jogging', 'bermain', 'toilet', 'tempat_duduk']

function setField(key, value) {
  emit('patch', { [key]: value })
}

function toggleFacilityOpt(opt, checked) {
  const current = Array.isArray(props.details.facilities) ? props.details.facilities : []
  const next = checked ? [...new Set([...current, opt])] : current.filter((x) => x !== opt)
  emit('patch', { facilities: next })
}
</script>

<template>
  <div class="p-3 rounded-box border border-base-300 bg-base-200/40 space-y-3 text-xs">
    <template v-if="category === 'macet'">
      <label for="sg-det-peak" class="block font-semibold">{{ t('report.peakTime') }}</label>
      <select
        id="sg-det-peak"
        :value="details.peakTime"
        class="select select-xs select-bordered w-full"
        @change="setField('peakTime', $event.target.value)"
      >
        <option value="pagi">{{ t('report.peak.pagi') }}</option>
        <option value="sore">{{ t('report.peak.sore') }}</option>
        <option value="malam">{{ t('report.peak.malam') }}</option>
        <option value="sepanjang_hari">{{ t('report.peak.sepanjang_hari') }}</option>
      </select>
    </template>

    <template v-else-if="category === 'banjir'">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
        <div>
          <label for="sg-det-water" class="block font-semibold mb-1">{{ t('report.waterLevel') }}</label>
          <input
            id="sg-det-water"
            :value="details.waterLevel"
            type="number"
            min="5"
            max="300"
            class="input input-xs input-bordered w-full"
            @input="setField('waterLevel', Number($event.target.value) || 0)"
          />
        </div>
        <div>
          <label for="sg-det-cause" class="block font-semibold mb-1">{{ t('report.cause') }}</label>
          <select
            id="sg-det-cause"
            :value="details.cause"
            class="select select-xs select-bordered w-full"
            @change="setField('cause', $event.target.value)"
          >
            <option value="hujan">{{ t('report.causes.hujan') }}</option>
            <option value="saluran_tersumbat">{{ t('report.causes.saluran_tersumbat') }}</option>
            <option value="luapan_kali">{{ t('report.causes.luapan_kali') }}</option>
          </select>
        </div>
      </div>
    </template>

    <template v-else-if="category === 'sampah'">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex-1 min-w-36">
          <label for="sg-det-priority" class="block font-semibold mb-1">{{ t('report.priority') }}</label>
          <select
            id="sg-det-priority"
            :value="details.priority"
            class="select select-xs select-bordered w-full"
            @change="setField('priority', $event.target.value)"
          >
            <option value="normal">{{ t('report.priorities.normal') }}</option>
            <option value="prioritas">{{ t('report.priorities.prioritas') }}</option>
            <option value="darurat">{{ t('report.priorities.darurat') }}</option>
          </select>
        </div>
        <label class="flex items-center gap-2 cursor-pointer pt-4">
          <input
            :checked="Boolean(details.pickupIssue)"
            type="checkbox"
            class="checkbox checkbox-xs checkbox-primary"
            @change="setField('pickupIssue', $event.target.checked)"
          />
          <span>{{ t('report.pickupIssue') }}</span>
        </label>
      </div>
    </template>

    <template v-else-if="category === 'keamanan'">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
        <div>
          <label for="sg-det-inc" class="block font-semibold mb-1">{{ t('report.incidentType') }}</label>
          <select
            id="sg-det-inc"
            :value="details.incidentType"
            class="select select-xs select-bordered w-full"
            @change="setField('incidentType', $event.target.value)"
          >
            <option value="begal">{{ t('report.incidents.begal') }}</option>
            <option value="curanmor">{{ t('report.incidents.curanmor') }}</option>
            <option value="tawuran">{{ t('report.incidents.tawuran') }}</option>
            <option value="minim_lampu">{{ t('report.incidents.minim_lampu') }}</option>
            <option value="parkir_liar">{{ t('report.incidents.parkir_liar') }}</option>
          </select>
        </div>
        <div>
          <label for="sg-det-tod" class="block font-semibold mb-1">{{ t('report.timeOfDay') }}</label>
          <select
            id="sg-det-tod"
            :value="details.timeOfDay"
            class="select select-xs select-bordered w-full"
            @change="setField('timeOfDay', $event.target.value)"
          >
            <option value="siang">{{ t('report.times.siang') }}</option>
            <option value="malam">{{ t('report.times.malam') }}</option>
            <option value="dini_hari">{{ t('report.times.dini_hari') }}</option>
          </select>
        </div>
      </div>
    </template>

    <template v-else-if="category === 'rth'">
      <div>
        <label for="sg-det-rating" class="block font-semibold mb-1">{{ t('report.rating') }}: {{ details.rating }}/5</label>
        <input
          id="sg-det-rating"
          :value="details.rating"
          type="range"
          min="1"
          max="5"
          :aria-valuetext="`${details.rating} / 5`"
          class="range range-xs range-primary"
          @input="setField('rating', Number($event.target.value) || 3)"
        />
      </div>
      <div>
        <span class="block font-semibold mb-1">{{ t('report.facilities') }}</span>
        <div class="flex flex-wrap gap-2">
          <label
            v-for="opt in RTH_FACILITY_OPTS"
            :key="opt"
            class="flex items-center gap-1.5 cursor-pointer"
          >
            <input
              :checked="Array.isArray(details.facilities) && details.facilities.includes(opt)"
              :value="opt"
              type="checkbox"
              class="checkbox checkbox-xs checkbox-primary"
              @change="toggleFacilityOpt(opt, $event.target.checked)"
            />
            <span>{{ t(`report.facilityOpts.${opt}`) }}</span>
          </label>
        </div>
      </div>
    </template>
  </div>
</template>
