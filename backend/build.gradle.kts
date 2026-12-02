plugins {
    java
    id("org.springframework.boot") version "3.5.16"
    id("io.spring.dependency-management") version "1.1.7"
}
group = "io.github.blackxzin.tradingfloors"
version = "0.1.0"
java { toolchain { languageVersion.set(JavaLanguageVersion.of(21)) } }
repositories { mavenCentral() }
// versions with published security fixes (Cyber review, phase 1)
extra["tomcat.version"] = "10.1.62"
extra["jackson-bom.version"] = "2.21.7"
extra["postgresql.version"] = "42.7.15"
dependencyLocking { lockAllConfigurations() }
dependencies {
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-websocket")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    runtimeOnly("org.postgresql:postgresql")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testRuntimeOnly("com.h2database:h2")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}
tasks.withType<JavaCompile> { options.encoding = "UTF-8" }
tasks.withType<Test> { useJUnitPlatform() }
tasks.named<org.springframework.boot.gradle.tasks.run.BootRun>("bootRun") { workingDir = projectDir }
