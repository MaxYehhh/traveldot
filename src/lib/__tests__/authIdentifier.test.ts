import { describe, it, expect } from 'vitest'
import { toAuthEmail, isUsernameEmail, getUsername, getUserLabel } from '../authIdentifier'

describe('authIdentifier', () => {
    it('Email 輸入維持原樣（去除前後空白）', () => {
        expect(toAuthEmail('  user@gmail.com ')).toBe('user@gmail.com')
    })

    it('使用者名稱轉為內部 Email（小寫）', () => {
        expect(toAuthEmail(' Test ')).toBe('test@traveldot.invalid')
    })

    it('辨識使用者名稱帳號並取回名稱', () => {
        expect(isUsernameEmail('test@traveldot.invalid')).toBe(true)
        expect(isUsernameEmail('user@gmail.com')).toBe(false)
        expect(getUsername('test@traveldot.invalid')).toBe('test')
        expect(getUsername('user@gmail.com')).toBeNull()
    })

    it('顯示名稱優先順序：displayName > 使用者名稱 > Email', () => {
        expect(getUserLabel({ displayName: 'Max', email: 'test@traveldot.invalid' })).toBe('Max')
        expect(getUserLabel({ displayName: null, email: 'test@traveldot.invalid' })).toBe('test')
        expect(getUserLabel({ displayName: null, email: 'user@gmail.com' })).toBe('user@gmail.com')
        expect(getUserLabel(null)).toBe('')
    })
})
