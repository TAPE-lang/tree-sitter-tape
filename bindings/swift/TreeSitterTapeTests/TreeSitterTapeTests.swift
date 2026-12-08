import XCTest
import SwiftTreeSitter
import TreeSitterTape

final class TreeSitterTapeTests: XCTestCase {
    func testCanLoadGrammar() throws {
        let parser = Parser()
        let language = Language(language: tree_sitter_tape())
        XCTAssertNoThrow(try parser.setLanguage(language),
                         "Error loading TAPE grammar")
    }
}
