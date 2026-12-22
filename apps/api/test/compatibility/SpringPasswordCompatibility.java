import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

// Prueba aislada: no inicia Spring Boot ni utiliza claves, usuarios o BD de Eureka.
public class SpringPasswordCompatibility {
    public static void main(String[] args) throws Exception {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String password = new String(Base64.getDecoder().decode(reader.readLine()), StandardCharsets.UTF_8);
        String encoded = new String(Base64.getDecoder().decode(reader.readLine()), StandardCharsets.UTF_8);
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
        if (!encoder.matches(password, encoded)) throw new IllegalStateException("BCrypt incompatible");
        // Hash de contraseña ficticia capturado por el script, no por el log.
        System.out.print(Base64.getEncoder().encodeToString(encoder.encode(password).getBytes(StandardCharsets.UTF_8)));
    }
}
