/**
 * @file Parser for the TAPE programming language
 * @author Theophilus Nenhanga <theonenhanga@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dts/grammar.d.ts" />

const PREC = {
  assign: 1,
  range: 2,
  or: 3,
  and: 4,
  bit_or: 5,
  bit_xor: 6,
  bit_and: 7,
  equality: 8,
  comparison: 9,
  shift: 10,
  term: 11,
  factor: 12,
  unary: 13,
  postfix: 14,
};

function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

// One or more, with an optional trailing comma.
function commaSep1T(rule) {
  return seq(commaSep1(rule), optional(','));
}

// One or more, separated by `+` (used for trait bounds).
function plusSep1(rule) {
  return seq(rule, repeat(seq('+', rule)));
}

module.exports = grammar({
  name: 'tape',

  word: ($) => $.identifier,

  extras: ($) => [/\s/, $.comment],

  conflicts: ($) => [
    [$._statement, $._primary],
    [$.defer_statement, $._primary],
    [$.errdefer_statement, $._primary],
    [$._if_branch, $._expression],
  ],

  rules: {
    source_file: ($) => repeat($._declaration),

    // ---------------------------------------------------------------
    // Declarations
    // ---------------------------------------------------------------
    _declaration: ($) =>
      choice(
        // `pub` applies to declarations that can be exported. It is not valid
        // on `var`, so `var` is a separate alternative below.
        seq(optional('pub'), $._public_declaration),
        $.variable_declaration,
        $._statement,
      ),

    _public_declaration: ($) =>
      choice(
        $.constant_declaration,
        $.function_declaration,
        $.coroutine_declaration,
        $.type_declaration,
        $.struct_declaration,
        $.enum_declaration,
        $.trait_declaration,
        $.error_declaration,
        $.use_declaration,
        // Native declarations are top-level in TAPE. Tree-sitter applies them
        // everywhere for editor resilience.
        $.native_function_declaration,
        $.native_struct_declaration,
      ),

    use_declaration: ($) =>
      seq(
        'use',
        commaSep1($.import_item),
        'from',
        field('source', $.string),
        ';',
      ),

    import_item: ($) =>
      seq(
        field('name', $.identifier),
        optional(seq('as', field('alias', $.identifier))),
      ),

    variable_declaration: ($) =>
      seq(
        'var',
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
        '=',
        field('value', $._expression),
        ';',
      ),

    constant_declaration: ($) =>
      seq(
        'const',
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
        '=',
        field('value', $._expression),
        ';',
      ),

    function_declaration: ($) =>
      seq(
        'fn',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', $.parameters),
        '->',
        field('return_type', $._type),
        field('body', $._statement),
      ),

    native_function_declaration: ($) =>
      seq(
        'native',
        'fn',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', $.parameters),
        '->',
        field('return_type', $._type),
        ';',
      ),

    coroutine_declaration: ($) =>
      seq(
        'co',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', $.parameters),
        '->',
        field('return_type', $.coroutine_return_type),
        field('body', $._statement),
      ),

    type_declaration: ($) =>
      seq(
        'type',
        field('name', alias($.identifier, $.type_identifier)),
        optional(field('type_parameters', $.type_parameters)),
        '=',
        field('type', $._type),
        ';',
      ),

    // ---------------------------------------------------------------
    // Generic parameters
    // ---------------------------------------------------------------
    type_parameters: ($) => seq('[', commaSep1($.type_parameter), ']'),

    type_parameter: ($) =>
      seq(
        field('name', $.identifier),
        optional(seq(':', field('bound', plusSep1($._type)))),
      ),

    // ---------------------------------------------------------------
    // Traits
    // ---------------------------------------------------------------
    trait_declaration: ($) =>
      seq(
        'trait',
        field('name', alias($.identifier, $.type_identifier)),
        optional(field('type_parameters', $.type_parameters)),
        field('body', $.trait_body),
      ),

    trait_body: ($) =>
      seq(
        '{',
        repeat(
          choice($.trait_function_declaration, $.trait_coroutine_declaration),
        ),
        '}',
      ),

    // Trait requirements are public by definition; `pub` is accepted but
    // optional. Trait methods do not declare type parameters of their own.
    trait_function_declaration: ($) =>
      seq(
        optional('pub'),
        'fn',
        field('name', $.identifier),
        field('parameters', alias($.method_parameters, $.parameters)),
        '->',
        field('return_type', $._type),
        ';',
      ),

    trait_coroutine_declaration: ($) =>
      seq(
        optional('pub'),
        'co',
        field('name', $.identifier),
        field('parameters', alias($.method_parameters, $.parameters)),
        '->',
        field('return_type', $.coroutine_return_type),
        ';',
      ),

    // ---------------------------------------------------------------
    // Structs
    // ---------------------------------------------------------------
    struct_declaration: ($) =>
      seq(
        'struct',
        field('name', alias($.identifier, $.type_identifier)),
        optional(field('type_parameters', $.type_parameters)),
        field('body', $.struct_body),
      ),

    native_struct_declaration: ($) =>
      seq(
        'native',
        'struct',
        field('name', alias($.identifier, $.type_identifier)),
        optional(field('type_parameters', $.type_parameters)),
        field('body', $.native_struct_body),
      ),

    // A field must be followed by a comma unless it is the final member. Methods
    // may omit the comma; constants end with `;` and never take one.
    struct_body: ($) =>
      seq('{', repeat($._struct_member), optional($._final_struct_field), '}'),

    native_struct_body: ($) => seq('{', repeat($._native_struct_member), '}'),

    _struct_member: ($) =>
      choice(
        seq(optional('pub'), $.field_declaration, ','),
        seq(optional('pub'), $.struct_constant_declaration),
        seq(optional('pub'), $.method_declaration, optional(',')),
        seq(optional('pub'), $.coroutine_method_declaration, optional(',')),
        // Permissive: the compiler currently only allows `native fn` inside
        // `native struct`, but accepting it here keeps declarations such as
        // `std/io.tape` parseable while the compiler catches the semantic error.
        seq(optional('pub'), $.native_method_declaration, optional(',')),
      ),

    _final_struct_field: ($) => seq(optional('pub'), $.field_declaration),

    _native_struct_member: ($) =>
      choice(
        seq(optional('pub'), $.struct_constant_declaration),
        seq(optional('pub'), $.method_declaration, optional(',')),
        seq(optional('pub'), $.native_method_declaration, optional(',')),
      ),

    field_declaration: ($) =>
      seq(
        field('name', alias($.identifier, $.field_identifier)),
        ':',
        field('type', $._type),
        optional(seq('=', field('default', $._expression))),
      ),

    struct_constant_declaration: ($) =>
      seq(
        'const',
        field('name', $.identifier),
        ':',
        field('type', $._type),
        '=',
        field('value', $._expression),
        ';',
      ),

    method_declaration: ($) =>
      seq(
        'fn',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', alias($.method_parameters, $.parameters)),
        '->',
        field('return_type', $._type),
        field('body', $._statement),
      ),

    native_method_declaration: ($) =>
      seq(
        'native',
        'fn',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', alias($.method_parameters, $.parameters)),
        '->',
        field('return_type', $._type),
        ';',
      ),

    coroutine_method_declaration: ($) =>
      seq(
        'co',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', alias($.method_parameters, $.parameters)),
        '->',
        field('return_type', $.coroutine_return_type),
        field('body', $._statement),
      ),

    // ---------------------------------------------------------------
    // Enums and errors
    // ---------------------------------------------------------------
    enum_declaration: ($) =>
      seq(
        'enum',
        field('name', alias($.identifier, $.type_identifier)),
        optional(field('type_parameters', $.type_parameters)),
        field('body', $.variant_list),
      ),

    error_declaration: ($) =>
      seq(
        'error',
        field('name', alias($.identifier, $.type_identifier)),
        field('body', $.error_variant_list),
      ),

    variant_list: ($) =>
      seq('{', optional(commaSep1T($.enum_variant)), '}'),

    // `name` or `name: PayloadType`
    enum_variant: ($) =>
      seq(
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
      ),

    // Error variants cannot carry a payload.
    error_variant_list: ($) =>
      seq('{', optional(commaSep1T($.identifier)), '}'),

    // ---------------------------------------------------------------
    // Parameters
    // ---------------------------------------------------------------
    parameters: ($) => seq('(', optional(commaSep1T($.parameter)), ')'),

    // `self` may only appear as the first parameter of a struct method.
    method_parameters: ($) =>
      seq(
        '(',
        optional(
          choice(
            seq(
              $.self_parameter,
              optional(seq(',', optional(commaSep1T($.parameter)))),
            ),
            commaSep1T($.parameter),
          ),
        ),
        ')',
      ),

    self_parameter: (_) => 'self',

    parameter: ($) =>
      seq(field('name', $.identifier), ':', field('type', $._type)),

    // ---------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------
    // `??T` is not supported. An optional may contain an inferred error union
    // (`?!T`) or an error union (`?E!T`), but not another optional. Error
    // unions are right-associative, so `E!F!T` is accepted.
    _type: ($) =>
      choice(
        $.optional_type,
        $.error_union_type,
        $._type_atom,
      ),

    _non_optional_type: ($) =>
      choice(
        $.error_union_type,
        $._type_atom,
      ),

    optional_type: ($) =>
      prec.right(seq('?', field('inner', $._non_optional_type))),

    error_union_type: ($) =>
      prec.right(
        1,
        choice(
          seq('!', field('value', $._type)),
          seq(field('error', $._type_atom), '!', field('value', $._type)),
        ),
      ),

    // `Array`, `Table`, type aliases, and other generic types use the ordinary
    // identifier form. `Array` and `Table` are prelude declarations, not type
    // keywords. `Self` is an ordinary identifier here, resolved inside a trait.
    _type_atom: ($) =>
      choice(
        $.builtin_type,
        $.generic_type,
        alias($.identifier, $.type_identifier),
        $.anonymous_struct_type,
        $.tuple_type,
        $.function_type,
        $.coroutine_type,
      ),

    builtin_type: (_) =>
      choice(
        'Nil',
        'Bool',
        'Int',
        'Float',
        'String',
        'Never',
        'Range',
      ),

    // Higher precedence than a bare type identifier so `Foo[Bar]` is always a
    // generic type rather than an identifier followed by a stray `[`.
    generic_type: ($) =>
      prec(
        1,
        seq(
          field('name', alias($.identifier, $.type_identifier)),
          field('arguments', $.type_arguments),
        ),
      ),

    type_arguments: ($) => seq('[', commaSep1($._type), ']'),

    // struct { f1: Int, f2: String }  (used for enum payloads)
    anonymous_struct_type: ($) =>
      seq('struct', '{', optional(commaSep1T($.struct_type_field)), '}'),

    struct_type_field: ($) =>
      seq(
        field('name', alias($.identifier, $.field_identifier)),
        ':',
        field('type', $._type),
      ),

    tuple_type: ($) =>
      seq(
        '(',
        optional(commaSep1T($._type)),
        ')',
      ),

    function_type: ($) =>
      seq(
        'Fn',
        '(',
        optional($._type_list),
        ')',
        '->',
        field('return_type', $._type),
      ),

    coroutine_type: ($) =>
      seq(
        'co',
        '(',
        optional($._type_list),
        ')',
        '->',
        'co',
        '[',
        field('yield', $._type),
        ',',
        field('resume_with', $._type),
        ',',
        field('return', $._type),
        ']',
      ),

    _type_list: ($) => commaSep1($._type),

    // Declaration return shape: `(yield, resume_with, return)`; unlike the
    // coroutine *type*, declarations do not repeat `co` and square brackets.
    coroutine_return_type: ($) =>
      seq(
        '(',
        field('yield', $._type),
        ',',
        field('resume_with', $._type),
        ',',
        field('return', $._type),
        ')',
      ),

    // ---------------------------------------------------------------
    // Statements
    // ---------------------------------------------------------------
    _statement: ($) =>
      choice(
        $.block,
        $.while_statement,
        $.for_statement,
        $.if_statement,
        $.defer_statement,
        $.errdefer_statement,
        $.expression_statement,
      ),

    // prec 1: at statement position `{}` is a block, not an empty table.
    block: ($) => prec(1, seq('{', repeat($._declaration), '}')),

    expression_statement: ($) => seq($._expression, ';'),

    // Control-flow expressions that produce `Never`. `give` is also accepted
    // in expression-like branch positions (if/match/catch bind).
    _control_expression: ($) =>
      choice(
        $.return_expression,
        $.give_expression,
        $.panic_expression,
        $.break_expression,
        $.continue_expression,
      ),

    return_expression: ($) => prec.right(seq('return', optional($._expression))),

    give_expression: ($) => seq('give', $._expression),

    panic_expression: ($) => seq('panic', $._expression),

    break_expression: (_) => 'break',

    continue_expression: (_) => 'continue',

    // A deferred body is either a block or one expression statement.
    defer_statement: ($) =>
      seq('defer', field('body', choice($.block, $.expression_statement))),

    errdefer_statement: ($) =>
      seq('errdefer', field('body', choice($.block, $.expression_statement))),

    // Optional-unwrapping capture: `if (maybe) bind(x) { ... }`
    capture: ($) => seq('bind', '(', field('name', $.identifier), ')'),

    // `for` captures the iterable's value(s): one for ranges/arrays/strings,
    // two for tables (`bind (key, value)`).
    for_capture: ($) =>
      seq(
        'bind',
        '(',
        field('key', $.identifier),
        optional(seq(',', field('value', $.identifier))),
        ')',
      ),

    while_statement: ($) =>
      prec.right(
        seq(
          'while',
          '(',
          field('condition', $._expression),
          ')',
          optional($.capture),
          field('body', $._statement),
        ),
      ),

    for_statement: ($) =>
      prec.right(
        seq(
          'for',
          '(',
          field('iterable', $._expression),
          ')',
          field('capture', $.for_capture),
          field('body', $._statement),
        ),
      ),

    _if_branch: ($) =>
      choice(
        $._statement,
        $._control_expression,
      ),

    if_statement: ($) =>
      prec.right(
        seq(
          'if',
          '(',
          field('condition', $._expression),
          ')',
          optional($.capture),
          field('consequence', $._if_branch),
          optional($.else_clause),
        ),
      ),

    else_clause: ($) =>
      seq('else', field('alternative', $._if_branch)),

    // ---------------------------------------------------------------
    // Expressions
    // ---------------------------------------------------------------
    _expression: ($) =>
      choice(
        $._control_expression,
        $.assignment_expression,
        $.range_expression,
        $.catch_expression,
        $.binary_expression,
        $.unary_expression,
        $.resume_expression,
        $.yield_expression,
        $.call_expression,
        $.index_expression,
        $.generic_expression,
        $.field_expression,
        $.unwrap_expression,
        $._primary,
      ),

    assignment_expression: ($) =>
      prec.right(
        PREC.assign,
        seq(
          field('left', $._expression),
          field(
            'operator',
            choice('=', '+=', '-=', '*=', '/=', '%=', '**=', '++='),
          ),
          field('right', $._expression),
        ),
      ),

    range_expression: ($) =>
      prec.left(
        PREC.range,
        seq(
          field('start', $._expression),
          '..',
          field('end', $._expression),
        ),
      ),

    // `value catch fallback` or `value catch bind (error) { ... }`.
    catch_expression: ($) =>
      prec.left(
        PREC.or,
        seq(
          field('value', $._expression),
          'catch',
          choice(
            seq(
              field('capture', $.capture),
              field('handler', choice($.block, $._control_expression)),
            ),
            field('fallback', $._expression),
          ),
        ),
      ),

    binary_expression: ($) => {
      const table = [
        [PREC.or, choice('or', 'orelse')],
        [PREC.and, 'and'],
        [PREC.bit_or, '|'],
        [PREC.bit_xor, '^'],
        [PREC.bit_and, '&'],
        [PREC.equality, choice('==', '!=')],
        [PREC.comparison, choice('<', '<=', '>', '>=')],
        [PREC.shift, choice('<<', '>>')],
        [PREC.term, choice('+', '-', '++')],
        [PREC.factor, choice('*', '/', '%', '**')],
      ];

      return choice(
        ...table.map(([precedence, operator]) =>
          prec.left(
            precedence,
            seq(
              field('left', $._expression),
              field('operator', operator),
              field('right', $._expression),
            ),
          ),
        ),
      );
    },

    unary_expression: ($) =>
      prec.right(
        PREC.unary,
        seq(
          field('operator', choice('not', '-', '~', 'try')),
          field('argument', $._expression),
        ),
      ),

    // `resume coroutine` or `resume coroutine with value`.
    resume_expression: ($) =>
      prec.right(
        PREC.unary,
        seq(
          'resume',
          field('argument', $._expression),
          optional(seq('with', field('value', $._expression))),
        ),
      ),

    yield_expression: ($) =>
      seq('yield', field('value', $._expression)),

    call_expression: ($) =>
      prec.left(
        PREC.postfix,
        seq(
          field('function', $._expression),
          field('arguments', $.arguments),
        ),
      ),

    arguments: ($) =>
      seq('(', optional(commaSep1T($._expression)), ')'),

    index_expression: ($) =>
      prec.left(
        PREC.postfix,
        seq(
          field('value', $._expression),
          '[',
          field('index', $._expression),
          ']',
        ),
      ),

    // Explicit generic arguments: `id.[String]`, `Box.[Int].create(...)`.
    generic_expression: ($) =>
      prec.left(
        PREC.postfix,
        seq(
          field('value', $._expression),
          field('arguments', $.generic_arguments),
        ),
      ),

    generic_arguments: ($) => seq('.', $.type_arguments),

    field_expression: ($) =>
      prec.left(
        PREC.postfix,
        seq(
          field('value', $._expression),
          '.',
          field('field', choice(alias($.identifier, $.field_identifier), $.integer)),
        ),
      ),

    // x.?  (optional unwrap)
    unwrap_expression: ($) =>
      prec.left(PREC.postfix, seq(field('value', $._expression), '.?')),

    _primary: ($) =>
      choice(
        $.identifier,
        $.number,
        $.string,
        $.multiline_string,
        $.boolean,
        $.nil,
        $.parenthesized_expression,
        $.tuple_expression,
        $.array_expression,
        $.table_expression,
        $.struct_expression,
        $.match_expression,
        $.if_statement,
        $.block,
        $.function_expression,
        $.coroutine_expression,
      ),

    boolean: (_) => choice('true', 'false'),

    nil: (_) => 'nil',

    parenthesized_expression: ($) => seq('(', $._expression, ')'),

    // (), (a,), (a, b, ...). A trailing comma is only allowed for the
    // one-element form.
    tuple_expression: ($) =>
      choice(
        seq('(', ')'),
        seq(
          '(',
          $._expression,
          ',',
          optional(seq($._expression, repeat(seq(',', $._expression)))),
          ')',
        ),
      ),

    array_expression: ($) =>
      seq('[', optional(commaSep1T($._expression)), ']'),

    // prec 2: at expression position `{}` is an empty table, while a block is
    // still chosen at statement position because `{}` has no trailing `;`.
    table_expression: ($) =>
      prec(2, seq('{', optional(commaSep1T($.table_entry)), '}')),

    table_entry: ($) =>
      seq(field('key', $._expression), ':', field('value', $._expression)),

    struct_expression: ($) =>
      seq(
        'new',
        optional(
          seq(
            field('name', alias($.identifier, $.type_identifier)),
            optional(field('type_arguments', $.type_arguments)),
          ),
        ),
        '{',
        optional(commaSep1T($.struct_init)),
        '}',
      ),

    struct_init: ($) =>
      seq(
        field('name', alias($.identifier, $.field_identifier)),
        '=',
        field('value', $._expression),
      ),

    match_expression: ($) =>
      seq(
        'match',
        '(',
        field('value', $._expression),
        ')',
        '{',
        repeat(seq($.match_arm, optional(','))),
        '}',
      ),

    // Patterns are ordinary expressions. An arm whose body is a block must be
    // followed by a comma unless it is the last arm; `optional(',')` keeps the
    // grammar resilient for incomplete code.
    match_arm: ($) =>
      choice(
        seq(
          field('pattern', $._expression),
          '=>',
          optional($.capture),
          field('body', $._statement),
        ),
        seq('else', '=>', field('body', $._statement)),
      ),

    function_expression: ($) =>
      seq(
        'fn',
        field('parameters', $.parameters),
        '->',
        field('return_type', $._type),
        field('body', $._statement),
      ),

    coroutine_expression: ($) =>
      seq(
        'co',
        field('parameters', $.parameters),
        '->',
        field('return_type', $.coroutine_return_type),
        field('body', $._statement),
      ),

    // ---------------------------------------------------------------
    // Lexical
    // ---------------------------------------------------------------
    // Reserved words are handled as keyword literals in the rules that accept
    // them. Tree-sitter does not subtract them from this pattern, so a reserved
    // word may still parse as an identifier in identifier positions; the
    // compiler rejects such code. `String` is intentionally an identifier here,
    // because it is only special in type position.
    identifier: (_) => /[a-zA-Z_][a-zA-Z0-9_]*/,

    // A `number` is either a decimal integer, a float, or a prefixed integer.
    number: ($) =>
      choice(
        $.integer,
        $.float,
        $.binary_integer,
        $.hex_integer,
      ),

    integer: (_) => token(/[0-9](_?[0-9])*/),
    // Matches decimals with an optional exponent as well as integer-mantissa
    // exponents such as `1e-12`; the exponent sign is optional.
    float: (_) =>
      token(
        /[0-9](_?[0-9])*(\.[0-9](_?[0-9])*([eE][+-]?[0-9](_?[0-9])*)?|[eE][+-]?[0-9](_?[0-9])*)/,
      ),
    binary_integer: (_) => token(/0b[01](_?[01])*/),
    hex_integer: (_) => token(/0x[0-9a-fA-F](_?[0-9a-fA-F])*/),

    // Escape sequences are decoded by the compiler. Strings are split into
    // fragments and escape sequences so editors can highlight escapes
    // separately. `token.immediate` prevents `extras` (whitespace and
    // comments) from being skipped inside a string. Single-line strings must
    // close on the same line; multiline strings are handled separately below.
    string: ($) =>
      seq(
        '"',
        repeat(choice($.string_fragment, $.escape_sequence)),
        '"',
      ),

    string_fragment: (_) => token.immediate(/[^"\\\n]+/),

    escape_sequence: (_) =>
      token.immediate(
        seq(
          '\\',
          choice(
            'n',
            'r',
            't',
            '\\',
            '"',
            seq('x', /[0-9a-fA-F]/, /[0-9a-fA-F]/),
            seq('u{', /[0-9a-fA-F]+/, '}'),
          ),
        ),
      ),

    // A multiline string starts with `\\`, and each continued line starts with
    // `\\`. The markers and the final newline are not part of the value.
    multiline_string: (_) =>
      token(
        seq(
          '\\\\',
          /[^\n]*/,
          repeat(seq('\n', '\\\\', /[^\n]*/)),
          optional('\n'),
        ),
      ),

    comment: (_) => token(seq('//', /[^\n]*/)),
  },
});
