import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  computeProbationSalaryAmount,
  convertProbationValueOnModeChange,
  formatNumberWithDots,
  formatProbationSalarySummary,
  formatSalaryWithUnit,
  formatStoreDisplayName,
  formatVnd,
  getActiveBaseSalary,
  sanitizeNumericInput,
  validateProbationSalaryValue,
} from './invitation-salary.ts'

describe('invitation-salary helpers', () => {
  it('sanitizes numeric input and formats thousand separators with dots', () => {
    assert.equal(sanitizeNumericInput('5.500.000 đ'), '5500000')
    assert.equal(sanitizeNumericInput('0085'), '85')
    assert.equal(sanitizeNumericInput('0'), '0')
    assert.equal(sanitizeNumericInput('abc'), '')

    assert.equal(formatNumberWithDots('5500000'), '5.500.000')
    assert.equal(formatNumberWithDots(0), '0')
    assert.equal(formatNumberWithDots(''), '')
    assert.equal(formatVnd('5500000'), '5.500.000 đ')
    assert.equal(formatSalaryWithUnit('25000', 'part_time'), '25.000 đ/giờ')
    assert.equal(formatSalaryWithUnit('6600000', 'full_time'), '6.600.000 đ/tháng')
  })

  it('resolves base salary for part-time vs full-time and computes probation amounts', () => {
    assert.equal(getActiveBaseSalary({ employee_type: 'part_time', hourly_rate: '25000', official_salary: '5500000' }), 25000)
    assert.equal(getActiveBaseSalary({ employee_type: 'full_time', hourly_rate: '25000', official_salary: '6600000' }), 6600000)

    assert.equal(computeProbationSalaryAmount('5500000', 'percent_of_official', '85'), 4675000)
    assert.equal(computeProbationSalaryAmount('25000', 'percent_of_official', '85'), 21250)
    assert.equal(computeProbationSalaryAmount('5500000', 'fixed_amount', '4500000'), 4500000)
    assert.equal(computeProbationSalaryAmount('0', 'percent_of_official', '85'), 0)
  })

  it('converts probation value properly when toggling between percent and fixed modes', () => {
    assert.equal(convertProbationValueOnModeChange('5500000', 'percent_of_official', '5500000'), '100')
    assert.equal(convertProbationValueOnModeChange('6000000', 'percent_of_official', '4800000'), '80')
    assert.equal(convertProbationValueOnModeChange('5500000', 'percent_of_official', '85'), '85')
    assert.equal(convertProbationValueOnModeChange('5500000', 'fixed_amount', '85'), '4675000')
    assert.equal(convertProbationValueOnModeChange('25000', 'fixed_amount', '85'), '21250')
    assert.equal(convertProbationValueOnModeChange('5500000', 'fixed_amount', ''), '4675000')
  })

  it('validates percent mode in range 1..100 and rejects raw salary amounts', () => {
    assert.equal(validateProbationSalaryValue('percent_of_official', '85'), undefined)
    assert.ok(validateProbationSalaryValue('percent_of_official', '5500000'))
    assert.ok(validateProbationSalaryValue('percent_of_official', '0'))
    assert.ok(validateProbationSalaryValue('percent_of_official', '120'))
    assert.equal(validateProbationSalaryValue('fixed_amount', '4500000'), undefined)
    assert.ok(validateProbationSalaryValue('fixed_amount', '0'))
  })

  it('formats probation salary summary accurately for both FT and PT without appending đ to %', () => {
    const ftSummary = formatProbationSalarySummary({
      is_probationary: true,
      employee_type: 'full_time',
      official_salary: 5500000,
      probation_salary_mode: 'percent_of_official',
      probation_salary_value: 85,
      probation_end_date: '2027-02-04',
    })
    assert.equal(ftSummary, '85% lương chính thức (4.675.000 đ/tháng) · đến 2027-02-04')
    assert.ok(!ftSummary.includes('85 đ'))

    const ptSummary = formatProbationSalarySummary({
      is_probationary: true,
      employee_type: 'part_time',
      hourly_rate: 25000,
      probation_salary_mode: 'percent_of_official',
      probation_salary_value: 85,
      probation_end_date: '2027-02-04',
    })
    assert.equal(ptSummary, '85% lương chính thức (21.250 đ/giờ) · đến 2027-02-04')

    const fixedSummary = formatProbationSalarySummary({
      is_probationary: true,
      employee_type: 'full_time',
      official_salary: 5500000,
      probation_salary_mode: 'fixed_amount',
      probation_salary_value: 4500000,
    })
    assert.equal(fixedSummary, '4.500.000 đ/tháng')
    assert.equal(formatStoreDisplayName('Homies Milk Tea - Tân Bình'), 'Tân Bình')
  })
})
