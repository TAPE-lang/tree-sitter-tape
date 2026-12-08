import io.github.treesitter.jtreesitter.Language;
import io.github.treesitter.jtreesitter.tape.TreeSitterTape;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

public class TreeSitterTapeTest {
    @Test
    public void testCanLoadLanguage() {
        assertDoesNotThrow(() -> new Language(TreeSitterTape.language()));
    }
}
