import { describe, it, expect } from 'vitest';
import { validateLatex, validateQuestionLatex } from './latexValidator';

describe('LaTeX Validator', () => {
  describe('validateLatex', () => {
    it('should pass for valid LaTeX with proper brackets', () => {
      const content = '$\\hat{Y} = \\beta_0 + \\beta_1 X$';
      const result = validateLatex(content);
      expect(result.isValid).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('should detect unclosed curly brackets', () => {
      const content = '$\\hat{Y = \\beta_0 + \\beta_1 X$';
      const result = validateLatex(content);
      expect(result.isValid).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues[0].type).toBe('unclosed_bracket');
    });

    it('should detect unclosed dollar signs', () => {
      const content = '$\\hat{Y} = \\beta_0 + \\beta_1 X';
      const result = validateLatex(content);
      expect(result.isValid).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues[0].type).toBe('unclosed_dollar');
    });

    it('should detect unsupported commands', () => {
      const content = '$\\includegraphics{image.png}$';
      const result = validateLatex(content);
      expect(result.isValid).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues[0].type).toBe('unsupported_command');
    });

    it('should detect malformed environments', () => {
      const content = '\\begin{matrix} a & b \\\\ c & d';
      const result = validateLatex(content);
      expect(result.isValid).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues[0].type).toBe('malformed_environment');
    });

    it('should warn about parentheses LaTeX syntax', () => {
      const content = '$\\hat(Y) = 2000 + 5X$';
      const result = validateLatex(content);
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.warnings[0].type).toBe('warning');
      expect(result.warnings[0].message).toContain('圓括號');
    });

    it('should pass for content without LaTeX', () => {
      const content = 'This is plain text without any LaTeX.';
      const result = validateLatex(content);
      expect(result.isValid).toBe(true);
      expect(result.issues).toHaveLength(0);
      expect(result.warnings).toHaveLength(0);
    });

    it('should handle complex valid LaTeX', () => {
      const content = '$\\alpha + \\beta = \\gamma$ and $\\frac{a}{b} = \\sqrt{c}$';
      const result = validateLatex(content);
      expect(result.isValid).toBe(true);
      expect(result.issues).toHaveLength(0);
    });

    it('should handle LaTeX environments correctly', () => {
      const content = '\\begin{matrix} a & b \\\\ c & d \\end{matrix}';
      const result = validateLatex(content);
      expect(result.isValid).toBe(true);
      expect(result.issues).toHaveLength(0);
    });
  });

  describe('validateQuestionLatex', () => {
    it('should validate question with no LaTeX', () => {
      const question = {
        id: 1,
        questionNumberInPdf: '1',
        question: 'What is 2 + 2?',
        explanation: 'The answer is 4.',
        options: { A: '3', B: '4', C: '5', D: '6' },
      };
      const result = validateQuestionLatex(question);
      expect(result.hasErrors).toBe(false);
      expect(result.hasWarnings).toBe(false);
    });

    it('should detect errors in question field', () => {
      const question = {
        id: 1,
        questionNumberInPdf: '1',
        question: '$\\hat{Y = \\beta_0$',
        explanation: null,
        options: {},
      };
      const result = validateQuestionLatex(question);
      expect(result.hasErrors).toBe(true);
      expect(result.fieldIssues.question).toBeDefined();
      expect(result.fieldIssues.question!.issues.length).toBeGreaterThan(0);
    });

    it('should detect errors in explanation field', () => {
      const question = {
        id: 1,
        questionNumberInPdf: '1',
        question: 'Valid question',
        explanation: '$\\alpha + \\beta$',
        options: {},
      };
      const result = validateQuestionLatex(question);
      expect(result.hasErrors).toBe(false);
      expect(result.hasWarnings).toBe(false);
    });

    it('should detect errors in options', () => {
      const question = {
        id: 1,
        questionNumberInPdf: '1',
        question: 'Valid question',
        explanation: null,
        options: {
          A: '$\\hat{Y}$',
          B: '$\\beta_0$',
          C: '$\\includegraphics{img.png}$',
        },
      };
      const result = validateQuestionLatex(question);
      expect(result.hasErrors).toBe(true);
      expect(result.fieldIssues.options).toBeDefined();
      expect(result.fieldIssues.options!['C']).toBeDefined();
    });

    it('should detect warnings in question', () => {
      const question = {
        id: 1,
        questionNumberInPdf: '1',
        question: '$\\hat(Y) = 2000 + 5X$',
        explanation: null,
        options: {},
      };
      const result = validateQuestionLatex(question);
      expect(result.hasWarnings).toBe(true);
      expect(result.fieldIssues.question).toBeDefined();
      expect(result.fieldIssues.question!.warnings.length).toBeGreaterThan(0);
    });

    it('should return correct question number', () => {
      const question = {
        id: 123,
        questionNumberInPdf: '第 30 題',
        question: 'Test question',
        explanation: null,
        options: {},
      };
      const result = validateQuestionLatex(question);
      expect(result.questionId).toBe(123);
      expect(result.questionNumber).toBe('第 30 題');
    });

    it('should handle null explanation', () => {
      const question = {
        id: 1,
        questionNumberInPdf: '1',
        question: '$\\alpha + \\beta$',
        explanation: null,
        options: {},
      };
      const result = validateQuestionLatex(question);
      expect(result.fieldIssues.explanation).toBeUndefined();
    });
  });
});
