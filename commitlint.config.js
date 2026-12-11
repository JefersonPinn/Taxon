export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Descrições em pt-BR podem começar com maiúscula (nomes próprios, siglas).
    'subject-case': [0],
  },
};
